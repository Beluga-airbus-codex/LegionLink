"""Remote command-line runner (PowerShell / CMD), process manager, and clipboard sync for LegionLink."""

from __future__ import annotations

import os
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any, Optional

import psutil

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
MAX_OUTPUT_CHARS = 16_000


class ShellTools:
    """Provides stateful remote shell execution, process control, and clipboard sync."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._cwd = str(Path.home())

    def get_cwd(self) -> str:
        with self._lock:
            return self._cwd

    def execute_command(
        self,
        command: str,
        shell: str = "powershell",
        timeout_sec: int = 20,
    ) -> dict[str, Any]:
        cmd_str = (command or "").strip()
        if not cmd_str:
            return {
                "ok": False,
                "stdout": "",
                "stderr": "Пустая команда",
                "exit_code": 1,
                "cwd": self.get_cwd(),
                "duration_ms": 0,
            }

        shell_norm = "cmd" if str(shell).lower() == "cmd" else "powershell"
        timeout = max(2, min(60, int(timeout_sec or 20)))

        with self._lock:
            cwd = self._cwd

        # Handle standalone `cd <path>` directly so cwd persists seamlessly
        low = cmd_str.lower()
        if low == "cd" or low.startswith("cd ") or low.startswith("set-location "):
            target = cmd_str.split(None, 1)[1].strip().strip('"').strip("'") if " " in cmd_str else str(Path.home())
            if target.startswith("/d ") or target.startswith("/D "):
                target = target[3:].strip().strip('"').strip("'")
            if target in ("~", ""):
                new_path = Path.home()
            else:
                p = Path(os.path.expandvars(target))
                new_path = p if p.is_absolute() else (Path(cwd) / p)
            try:
                resolved = new_path.resolve()
                if resolved.is_dir():
                    with self._lock:
                        self._cwd = str(resolved)
                    return {
                        "ok": True,
                        "stdout": str(resolved),
                        "stderr": "",
                        "exit_code": 0,
                        "cwd": str(resolved),
                        "duration_ms": 1,
                    }
                return {
                    "ok": False,
                    "stdout": "",
                    "stderr": f"Директория не найдена: {resolved}",
                    "exit_code": 1,
                    "cwd": cwd,
                    "duration_ms": 1,
                }
            except Exception as exc:
                return {
                    "ok": False,
                    "stdout": "",
                    "stderr": str(exc),
                    "exit_code": 1,
                    "cwd": cwd,
                    "duration_ms": 1,
                }

        started = time.perf_counter()
        try:
            if sys.platform == "win32":
                if shell_norm == "cmd":
                    args = ["cmd.exe", "/u", "/c", f"chcp 65001 >nul & {cmd_str}"]
                else:
                    ps_wrapped = (
                        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "
                        "$OutputEncoding = [System.Text.Encoding]::UTF8; "
                        f"{cmd_str}"
                    )
                    args = [
                        "powershell.exe",
                        "-NoProfile",
                        "-NonInteractive",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-Command",
                        ps_wrapped,
                    ]
            else:
                args = ["/bin/sh", "-c", cmd_str]

            proc = subprocess.run(
                args,
                cwd=cwd if os.path.isdir(cwd) else None,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout,
                creationflags=CREATE_NO_WINDOW,
            )
            dur_ms = int(round((time.perf_counter() - started) * 1000))
            out = (proc.stdout or "").rstrip()
            err = (proc.stderr or "").rstrip()
            if len(out) > MAX_OUTPUT_CHARS:
                out = out[:MAX_OUTPUT_CHARS] + "\n... [вывод обрезан]"
            if len(err) > MAX_OUTPUT_CHARS:
                err = err[:MAX_OUTPUT_CHARS] + "\n... [вывод обрезан]"
            return {
                "ok": proc.returncode == 0,
                "stdout": out,
                "stderr": err,
                "exit_code": proc.returncode,
                "cwd": cwd,
                "duration_ms": dur_ms,
            }
        except subprocess.TimeoutExpired:
            dur_ms = int(round((time.perf_counter() - started) * 1000))
            return {
                "ok": False,
                "stdout": "",
                "stderr": f"Превышен таймаут ({timeout} сек)",
                "exit_code": -1,
                "cwd": cwd,
                "duration_ms": dur_ms,
            }
        except Exception as exc:
            dur_ms = int(round((time.perf_counter() - started) * 1000))
            return {
                "ok": False,
                "stdout": "",
                "stderr": f"Ошибка запуска: {exc}",
                "exit_code": -1,
                "cwd": cwd,
                "duration_ms": dur_ms,
            }

    @staticmethod
    def list_processes(sort_by: str = "cpu", query: str = "", limit: int = 30) -> list[dict[str, Any]]:
        q = (query or "").strip().lower()
        items: list[dict[str, Any]] = []
        cpu_count = max(1, psutil.cpu_count(logical=True) or 1)
        for proc in psutil.process_iter(["pid", "name", "cpu_percent", "memory_info"]):
            try:
                info = proc.info
                pid = int(info.get("pid") or 0)
                if pid <= 4:
                    continue
                name = str(info.get("name") or "")
                if not name or name.lower() in ("system idle process", "system"):
                    continue
                if q and q not in name.lower() and q != str(pid):
                    continue
                raw_cpu = float(info.get("cpu_percent") or 0.0)
                cpu_norm = round(min(100.0, raw_cpu / cpu_count), 1)
                mem_info = info.get("memory_info")
                mem_mb = round((mem_info.rss / (1024 * 1024)) if mem_info else 0.0, 1)
                items.append({
                    "pid": pid,
                    "name": name,
                    "cpu": cpu_norm,
                    "ram_mb": mem_mb,
                })
            except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
                continue

        if str(sort_by).lower() == "ram":
            items.sort(key=lambda x: (x["ram_mb"], x["cpu"]), reverse=True)
        else:
            items.sort(key=lambda x: (x["cpu"], x["ram_mb"]), reverse=True)

        return items[: max(5, min(60, int(limit or 30)))]

    @staticmethod
    def kill_process(pid: int) -> tuple[bool, str]:
        try:
            target_pid = int(pid)
            if target_pid <= 4 or target_pid == os.getpid():
                return False, "Нельзя завершить системный или текущий процесс"
            proc = psutil.Process(target_pid)
            name = proc.name()
            proc.terminate()
            try:
                proc.wait(timeout=2.0)
            except psutil.TimeoutExpired:
                proc.kill()
            return True, f"Завершён: {name} (PID {target_pid})"
        except psutil.NoSuchProcess:
            return False, f"Процесс PID {pid} уже не запущен"
        except psutil.AccessDenied:
            return False, f"Нет прав для завершения PID {pid} (запустите агент от Админа)"
        except Exception as exc:
            return False, f"Ошибка завершения: {exc}"

    @staticmethod
    def get_clipboard() -> tuple[bool, str, str]:
        if sys.platform == "win32":
            try:
                import win32clipboard
                import win32con

                win32clipboard.OpenClipboard()
                try:
                    if win32clipboard.IsClipboardFormatAvailable(win32con.CF_UNICODETEXT):
                        data = win32clipboard.GetClipboardData(win32con.CF_UNICODETEXT)
                        text = str(data or "")[:16_000]
                        return True, "Буфер ПК получен", text
                    return True, "В буфере ПК нет текста", ""
                finally:
                    win32clipboard.CloseClipboard()
            except Exception:
                pass
            try:
                proc = subprocess.run(
                    ["powershell.exe", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=3,
                    creationflags=CREATE_NO_WINDOW,
                )
                return True, "Буфер ПК получен", (proc.stdout or "")[:16_000]
            except Exception as exc:
                return False, f"Ошибка чтения буфера: {exc}", ""
        return False, "Буфер доступен только на Windows", ""

    @staticmethod
    def set_clipboard(text: str) -> tuple[bool, str]:
        content = str(text or "")[:16_000]
        if sys.platform == "win32":
            try:
                import win32clipboard
                import win32con

                win32clipboard.OpenClipboard()
                try:
                    win32clipboard.EmptyClipboard()
                    win32clipboard.SetClipboardData(win32con.CF_UNICODETEXT, content)
                    return True, f"Скопировано в буфер ПК ({len(content)} симв.)"
                finally:
                    win32clipboard.CloseClipboard()
            except Exception:
                pass
            try:
                proc = subprocess.run(
                    ["clip.exe"],
                    input=content.encode("utf-16le"),
                    capture_output=True,
                    timeout=3,
                    creationflags=CREATE_NO_WINDOW,
                )
                if proc.returncode == 0:
                    return True, f"Скопировано в буфер ПК ({len(content)} симв.)"
            except Exception as exc:
                return False, f"Ошибка записи в буфер: {exc}"
        return False, "Буфер доступен только на Windows"

    @staticmethod
    def open_url(url: str) -> tuple[bool, str]:
        clean = (url or "").strip()
        if not clean:
            return False, "Пустая ссылка"
        if not clean.startswith(("http://", "https://")):
            clean = "https://" + clean
        try:
            webbrowser.open(clean)
            return True, f"Открыто в браузере: {clean[:48]}"
        except Exception as exc:
            return False, f"Не удалось открыть ссылку: {exc}"
