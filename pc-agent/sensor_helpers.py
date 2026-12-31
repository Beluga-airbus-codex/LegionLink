"""Auto-launcher and manager for companion PC hardware apps (Lenovo Legion Toolkit, LibreHardwareMonitor, HWiNFO).

Ensures required tools for accurate CPU/GPU/battery/fan temperatures and Legion hardware control
are configured and running silently in the background.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from typing import Any, Optional

import psutil

logger = logging.getLogger("legionlink.helpers")

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
DETACHED_PROCESS = 0x00000008 if sys.platform == "win32" else 0

LHM_RELEASES_API = "https://api.github.com/repos/LibreHardwareMonitor/LibreHardwareMonitor/releases/latest"

LHM_DEFAULT_CONFIG = """<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <appSettings>
    <add key="mainForm.Location.X" value="100" />
    <add key="mainForm.Location.Y" value="100" />
    <add key="minTrayMenuItem" value="true" />
    <add key="minCloseMenuItem" value="true" />
    <add key="startMinMenuItem" value="true" />
    <add key="runWebServerMenuItem" value="true" />
    <add key="listenerIp" value="127.0.0.1" />
    <add key="listenerPort" value="8085" />
    <add key="cpuMenuItem" value="true" />
    <add key="gpuMenuItem" value="true" />
    <add key="batteryMenuItem" value="true" />
    <add key="motherboardMenuItem" value="true" />
  </appSettings>
</configuration>
"""


def _is_process_running(name_substrings: tuple[str, ...]) -> bool:
    targets = tuple(s.lower() for s in name_substrings)
    try:
        for proc in psutil.process_iter(["name"]):
            pname = (proc.info.get("name") or "").lower()
            if any(t in pname for t in targets):
                return True
    except Exception:
        pass
    return False


def _spawn_background(exe_path: Path, args: list[str] | None = None, elevated: bool = False) -> bool:
    if sys.platform != "win32" or not exe_path.is_file():
        return False
    args_list = args or []
    try:
        if elevated:
            import ctypes

            params = " ".join(f'"{a}"' if " " in a else a for a in args_list)
            rc = ctypes.windll.shell32.ShellExecuteW(
                None, "runas", str(exe_path), params, str(exe_path.parent), 7  # SW_SHOWMINNOACTIVE
            )
            return int(rc) > 32
        subprocess.Popen(
            [str(exe_path), *args_list],
            cwd=str(exe_path.parent),
            creationflags=CREATE_NO_WINDOW | DETACHED_PROCESS,
            close_fds=True,
        )
        return True
    except Exception as exc:
        logger.warning("Failed to launch %s: %s", exe_path, exc)
        return False


class HelperAppManager:
    """Finds, configures, installs (optional), and launches LLT and hardware sensor monitors."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir
        self.tools_dir = Path(os.environ.get("LOCALAPPDATA", str(data_dir))) / "LegionLink" / "tools"

    # --- Lenovo Legion Toolkit ---

    def find_llt_gui(self) -> Optional[Path]:
        local_app = os.environ.get("LOCALAPPDATA", "")
        prog_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        prog_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")

        candidates = [
            Path(prog_files) / "LenovoLegionToolkit" / "Lenovo Legion Toolkit.exe",
            Path(prog_files_x86) / "LenovoLegionToolkit" / "Lenovo Legion Toolkit.exe",
            Path(prog_files) / "Lenovo Legion Toolkit" / "Lenovo Legion Toolkit.exe",
        ]
        if local_app:
            candidates.extend([
                Path(local_app) / "Programs" / "LenovoLegionToolkit" / "Lenovo Legion Toolkit.exe",
                Path(local_app) / "LenovoLegionToolkit" / "Lenovo Legion Toolkit.exe",
            ])

        for p in candidates:
            if p.is_file():
                return p
        return None

    def ensure_llt_integrations_enabled(self) -> bool:
        """Ensure LLT CLI and HWiNFO custom registry sensors are enabled in integrations.json."""
        local_app = os.environ.get("LOCALAPPDATA", "")
        if not local_app:
            return False
        cfg_dir = Path(local_app) / "LenovoLegionToolkit"
        if not cfg_dir.is_dir():
            return False
        integ_path = cfg_dir / "integrations.json"
        try:
            data: dict[str, Any] = {}
            if integ_path.is_file():
                data = json.loads(integ_path.read_text(encoding="utf-8"))
            changed = False
            if not data.get("CLI"):
                data["CLI"] = True
                changed = True
            if not data.get("HWiNFO"):
                data["HWiNFO"] = True
                changed = True
            if changed:
                integ_path.write_text(json.dumps(data, indent=2), encoding="utf-8")
            return True
        except Exception as exc:
            logger.debug("Could not update LLT integrations.json: %s", exc)
            return False

    def is_llt_running(self) -> bool:
        return _is_process_running(("lenovo legion toolkit",))

    def ensure_llt_running(self) -> tuple[bool, str]:
        self.ensure_llt_integrations_enabled()
        if self.is_llt_running():
            return True, "Lenovo Legion Toolkit уже запущен"
        exe = self.find_llt_gui()
        if not exe:
            return False, "Lenovo Legion Toolkit не найден на ПК"
        ok = _spawn_background(exe, ["--minimized"], elevated=False)
        if not ok:
            ok = _spawn_background(exe, ["--minimized"], elevated=True)
        if ok:
            return True, "Lenovo Legion Toolkit запущен в фоне"
        return False, "Не удалось запустить Lenovo Legion Toolkit"

    # --- Hardware Temperature Monitors (LibreHardwareMonitor / OpenHardwareMonitor / HWiNFO) ---

    def find_sensor_monitor(self) -> tuple[Optional[str], Optional[Path]]:
        local_app = os.environ.get("LOCALAPPDATA", "")
        prog_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        prog_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
        user_home = Path.home()

        lhm_candidates = [
            self.tools_dir / "LibreHardwareMonitor" / "LibreHardwareMonitor.exe",
            Path(prog_files) / "LibreHardwareMonitor" / "LibreHardwareMonitor.exe",
            Path(prog_files_x86) / "LibreHardwareMonitor" / "LibreHardwareMonitor.exe",
            Path(r"C:\Tools\LibreHardwareMonitor\LibreHardwareMonitor.exe"),
            user_home / "Downloads" / "LibreHardwareMonitor" / "LibreHardwareMonitor.exe",
        ]
        if local_app:
            lhm_candidates.append(Path(local_app) / "Programs" / "LibreHardwareMonitor" / "LibreHardwareMonitor.exe")
        for p in lhm_candidates:
            if p.is_file():
                return "LibreHardwareMonitor", p

        ohm_candidates = [
            Path(prog_files) / "OpenHardwareMonitor" / "OpenHardwareMonitor.exe",
            Path(prog_files_x86) / "OpenHardwareMonitor" / "OpenHardwareMonitor.exe",
            Path(r"C:\Tools\OpenHardwareMonitor\OpenHardwareMonitor.exe"),
        ]
        for p in ohm_candidates:
            if p.is_file():
                return "OpenHardwareMonitor", p

        hwinfo_candidates = [
            Path(prog_files) / "HWiNFO64" / "HWiNFO64.EXE",
            Path(prog_files_x86) / "HWiNFO64" / "HWiNFO64.EXE",
            Path(prog_files) / "HWiNFO32" / "HWiNFO32.EXE",
        ]
        for p in hwinfo_candidates:
            if p.is_file():
                return "HWiNFO64", p

        return None, None

    def is_sensor_monitor_running(self) -> tuple[bool, Optional[str]]:
        if _is_process_running(("librehardwaremonitor",)):
            return True, "LibreHardwareMonitor"
        if _is_process_running(("openhardwaremonitor",)):
            return True, "OpenHardwareMonitor"
        if _is_process_running(("hwinfo64", "hwinfo32")):
            return True, "HWiNFO64"
        return False, None

    def _ensure_lhm_config(self, exe_path: Path) -> None:
        cfg_path = exe_path.with_suffix(".config")
        try:
            if not cfg_path.is_file():
                cfg_path.write_text(LHM_DEFAULT_CONFIG, encoding="utf-8")
                return
            txt = cfg_path.read_text(encoding="utf-8", errors="ignore")
            if 'key="runWebServerMenuItem"' not in txt:
                txt = txt.replace(
                    "</appSettings>",
                    '  <add key="runWebServerMenuItem" value="true" />\n'
                    '  <add key="startMinMenuItem" value="true" />\n'
                    '  <add key="minTrayMenuItem" value="true" />\n'
                    '  <add key="listenerIp" value="127.0.0.1" />\n'
                    '  <add key="listenerPort" value="8085" />\n'
                    "</appSettings>",
                )
                cfg_path.write_text(txt, encoding="utf-8")
            else:
                txt = txt.replace(
                    'key="runWebServerMenuItem" value="false"',
                    'key="runWebServerMenuItem" value="true"',
                )
                cfg_path.write_text(txt, encoding="utf-8")
        except Exception as exc:
            logger.debug("Could not patch LHM config: %s", exc)

    def install_libre_hardware_monitor(self) -> tuple[bool, str, Optional[Path]]:
        """Download portable LibreHardwareMonitor from official GitHub releases into tools_dir."""
        target_dir = self.tools_dir / "LibreHardwareMonitor"
        exe_path = target_dir / "LibreHardwareMonitor.exe"
        if exe_path.is_file():
            self._ensure_lhm_config(exe_path)
            return True, "LibreHardwareMonitor уже установлен", exe_path

        try:
            target_dir.mkdir(parents=True, exist_ok=True)
            req = urllib.request.Request(
                LHM_RELEASES_API,
                headers={"User-Agent": "LegionLink/2.1", "Accept": "application/vnd.github+json"},
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                release = json.loads(resp.read().decode("utf-8"))

            zip_url = None
            for asset in release.get("assets", []) or []:
                name = str(asset.get("name", "")).lower()
                if name.endswith(".zip") and "net472" in name:
                    zip_url = asset.get("browser_download_url")
                    break
            if not zip_url:
                for asset in release.get("assets", []) or []:
                    name = str(asset.get("name", "")).lower()
                    if name.endswith(".zip"):
                        zip_url = asset.get("browser_download_url")
                        break

            if not zip_url:
                return False, "Не найден zip-архив в релизах LibreHardwareMonitor", None

            zip_path = target_dir / "lhm_download.zip"
            dl_req = urllib.request.Request(zip_url, headers={"User-Agent": "LegionLink/2.1"})
            with urllib.request.urlopen(dl_req, timeout=45) as dl_resp, open(zip_path, "wb") as out_f:
                shutil.copyfileobj(dl_resp, out_f)

            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(target_dir)
            try:
                zip_path.unlink()
            except OSError:
                pass

            # Handle nested folder inside zip if present
            if not exe_path.is_file():
                found = list(target_dir.rglob("LibreHardwareMonitor.exe"))
                if found:
                    exe_path = found[0]

            if not exe_path.is_file():
                return False, "Архив скачан, но LibreHardwareMonitor.exe не найден", None

            self._ensure_lhm_config(exe_path)
            return True, "LibreHardwareMonitor установлен", exe_path
        except Exception as exc:
            return False, f"Ошибка скачивания LibreHardwareMonitor: {exc}", None

    def ensure_sensor_monitor_running(self, auto_install: bool = False) -> tuple[bool, str]:
        running, running_name = self.is_sensor_monitor_running()
        if running:
            return True, f"{running_name} уже запущен"

        name, exe = self.find_sensor_monitor()
        if not exe and auto_install:
            ok_inst, msg_inst, exe = self.install_libre_hardware_monitor()
            if not ok_inst or not exe:
                return False, msg_inst
            name = "LibreHardwareMonitor"

        if not exe or not name:
            return False, "LibreHardwareMonitor/HWiNFO не установлен (нажмите установку)"

        if name == "LibreHardwareMonitor":
            self._ensure_lhm_config(exe)
            # LHM requires elevation to read Intel Core Ultra MSR/package temps
            ok = _spawn_background(exe, [], elevated=True)
            if ok:
                return True, "LibreHardwareMonitor запущен (датчики CPU активны)"
            return False, "Запуск LibreHardwareMonitor отменён (нужны права UAC)"

        ok = _spawn_background(exe, [], elevated=False)
        if not ok:
            ok = _spawn_background(exe, [], elevated=True)
        return (ok, f"{name} запущен" if ok else f"Не удалось запустить {name}")

    def ensure_all(self, auto_install_lhm: bool = False) -> tuple[bool, str, dict[str, Any]]:
        """Ensure LLT and sensor monitor are running. Safe for startup or remote command."""
        messages: list[str] = []
        llt_ok, llt_msg = self.ensure_llt_running()
        messages.append(llt_msg)

        mon_ok, mon_msg = self.ensure_sensor_monitor_running(auto_install=auto_install_lhm)
        messages.append(mon_msg)

        # Brief wait so newly launched LLT / LHM can initialize
        if ("запущен" in llt_msg and "уже" not in llt_msg) or ("запущен" in mon_msg and "уже" not in mon_msg):
            time.sleep(1.2)

        return (llt_ok or mon_ok), " · ".join(messages), self.get_status()

    def get_status(self) -> dict[str, Any]:
        llt_exe = self.find_llt_gui()
        llt_running = self.is_llt_running()
        mon_running, mon_running_name = self.is_sensor_monitor_running()
        mon_name, mon_exe = self.find_sensor_monitor()
        return {
            "llt_installed": llt_exe is not None,
            "llt_running": llt_running,
            "sensor_app_installed": mon_exe is not None,
            "sensor_app_name": mon_running_name or mon_name,
            "sensor_app_running": mon_running,
        }
