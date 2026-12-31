"""Lenovo Legion Toolkit (llt.exe) integration with automatic Windows powercfg fallback.

Supports Gen 10+ Legion features including Extreme & Custom (GodMode) thermal modes,
3-way Battery Charging mode (Conservation / Normal / Rapid Charge), Night Charge,
Always-On USB, Hybrid GPU Mode, Instant Boot, Flip to Start, HDR, Over Drive,
Microphone, Touchpad Lock, Fn Lock, Win Key Lock, and Spectrum RGB Keyboard backlight.
"""

from __future__ import annotations

import ctypes
import locale
import os
import re
import shutil
import subprocess
import sys
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0

# Standard Windows Power Plan GUIDs
WIN_POWER_PLANS = {
    "quiet": "a1841308-3541-4fab-bc81-f71556f20b4a",         # Power Saver / Экономия энергии
    "balanced": "381b4222-f694-41f0-9685-ff5bb260df2e",      # Balanced / Сбалансированная
    "performance": "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c",   # High Performance / Высокая производительность
    "ultimate": "e9a42b02-d5df-448d-aa00-03f14749eb61",      # Ultimate Performance
}

# Windows 10/11 Modern Standby (S0ix) Power Overlay GUIDs
WIN_POWER_OVERLAYS = {
    "quiet": "961cc777-2547-4f9d-8174-7d86181b8a7a",         # Best Power Efficiency
    "balanced": "00000000-0000-0000-0000-000000000000",      # Balanced
    "performance": "ded574b5-45a0-4f42-8737-46345c09c238",   # Best Performance
}

GUID_RE = re.compile(r"([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})")
PLAN_NAME_RE = re.compile(r"\(([^)]+)\)")

# Canonical LLT feature keys -> human Russian labels for toast responses
LLT_FEATURE_LABELS = {
    "battery": "Режим батареи",
    "battery-night-charge": "Ночная зарядка АКБ",
    "always-on-usb": "Постоянный USB",
    "hybrid-mode": "Режим видеокарты",
    "instant-boot": "Мгновенное включение",
    "flip-to-start": "Включение при открытии крышки",
    "hdr": "HDR дисплея",
    "over-drive": "Over Drive",
    "microphone": "Микрофон",
    "touchpad-lock": "Блокировка тачпада",
    "fn-lock": "Блокировка Fn",
    "win-key": "Блокировка клавиши Win",
}

BOOL_FEATURES = {
    "battery-night-charge",
    "flip-to-start",
    "hdr",
    "over-drive",
    "microphone",
    "touchpad-lock",
    "fn-lock",
    "win-key",
}


class _GUID(ctypes.Structure):
    _fields_ = [
        ("Data1", ctypes.c_ulong),
        ("Data2", ctypes.c_ushort),
        ("Data3", ctypes.c_ushort),
        ("Data4", ctypes.c_ubyte * 8),
    ]

    @classmethod
    def from_string(cls, guid_str: str) -> "_GUID":
        u = uuid.UUID(guid_str)
        data4 = (ctypes.c_ubyte * 8)(*u.bytes[8:])
        return cls(u.time_low, u.time_mid, u.time_hi_version, data4)


def _decode_windows_output(raw: bytes) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        pass
    for enc in ("oem", "cp866", locale.getpreferredencoding(False), "cp1251"):
        try:
            return raw.decode(enc)
        except Exception:
            continue
    return raw.decode("utf-8", errors="ignore")


def _run_hidden(args: list[str], timeout: float = 4.0) -> tuple[int, str, str]:
    try:
        proc = subprocess.run(
            args,
            capture_output=True,
            timeout=timeout,
            creationflags=CREATE_NO_WINDOW,
        )
        return (
            proc.returncode,
            _decode_windows_output(proc.stdout).strip(),
            _decode_windows_output(proc.stderr).strip(),
        )
    except FileNotFoundError:
        return -1, "", "Executable not found"
    except subprocess.TimeoutExpired:
        return -2, "", "Command timed out"
    except Exception as exc:
        return -3, "", str(exc)


def _parse_bool_str(raw: str) -> Optional[bool]:
    low = raw.strip().lower()
    if low in ("on", "true", "1", "enabled", "yes"):
        return True
    if low in ("off", "false", "0", "disabled", "no"):
        return False
    return None


@dataclass
class LegionState:
    llt_available: bool = False
    llt_path: Optional[str] = None
    power_mode: str = "balanced"                    # quiet | balanced | performance | extreme | custom
    available_modes: list[str] = field(default_factory=lambda: ["quiet", "balanced", "performance"])
    power_mode_source: str = "windows"              # llt | windows
    battery_mode: Optional[str] = None              # conservation | normal | rapidcharge
    conservation_mode: Optional[bool] = None
    conservation_supported: bool = False
    windows_power_plan: str = "Сбалансированная"
    windows_power_guid: str = ""
    # Extended Lenovo Legion Toolkit hardware features
    battery_night_charge: Optional[bool] = None
    always_on_usb: Optional[str] = None             # off | onwhensleeping | onalways
    hybrid_mode: Optional[str] = None               # on | onigpuonly | onauto | off
    instant_boot: Optional[str] = None              # off | acadapter | usbpowerdelivery | acadapterandusbpowerdelivery
    flip_to_start: Optional[bool] = None
    hdr: Optional[bool] = None
    over_drive: Optional[bool] = None
    microphone: Optional[bool] = None
    touchpad_lock: Optional[bool] = None
    fn_lock: Optional[bool] = None
    win_key_lock: Optional[bool] = None
    spectrum_profile: Optional[int] = None          # 1..6
    spectrum_brightness: Optional[int] = None       # 0..9
    supported_features: list[str] = field(default_factory=list)


class LegionController:
    """Controls Lenovo Legion thermal/power modes, battery modes, hardware toggles, and Spectrum RGB."""

    def __init__(self, configured_llt_path: str = "") -> None:
        self._configured_llt_path = configured_llt_path
        self._llt_exe: Optional[str] = None
        self._llt_available: bool = False
        self._last_llt_probe: float = 0.0
        self._llt_features: dict[str, str] = {}         # normalized-key -> actual LLT feature key
        self._llt_values: dict[str, list[str]] = {}     # normalized-key -> allowed values
        self._cached_mode: str = "balanced"
        self._cached_available_modes: list[str] = ["quiet", "balanced", "performance"]
        self._cached_battery_mode: Optional[str] = None
        self._cached_conservation: Optional[bool] = None
        self._cached_ext: dict[str, Any] = {}
        self._cached_spectrum: dict[str, Optional[int]] = {"profile": None, "brightness": None}
        self._last_state_poll: float = 0.0
        self._last_ext_poll: float = 0.0
        self._cached_win_plan: tuple[str, str] = ("", "Сбалансированная")
        self._discover_llt(force=True)

    def _find_llt_executable(self) -> Optional[str]:
        candidates: list[Path] = []
        if self._configured_llt_path:
            candidates.append(Path(self._configured_llt_path))

        which_llt = shutil.which("llt") or shutil.which("llt.exe")
        if which_llt:
            candidates.append(Path(which_llt))

        local_app = os.environ.get("LOCALAPPDATA", "")
        prog_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        prog_files_x86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")

        if local_app:
            candidates.extend([
                Path(local_app) / "Programs" / "LenovoLegionToolkit" / "llt.exe",
                Path(local_app) / "LenovoLegionToolkit" / "llt.exe",
            ])
        candidates.extend([
            Path(prog_files) / "LenovoLegionToolkit" / "llt.exe",
            Path(prog_files_x86) / "LenovoLegionToolkit" / "llt.exe",
            Path(prog_files) / "Lenovo Legion Toolkit" / "llt.exe",
            Path(prog_files_x86) / "Lenovo Legion Toolkit" / "llt.exe",
        ])

        for path in candidates:
            if path.is_file():
                return str(path)
        return None

    def _discover_llt(self, force: bool = False) -> bool:
        now = time.monotonic()
        if not force and (now - self._last_llt_probe) < 25.0:
            return self._llt_available

        self._last_llt_probe = now
        self._llt_exe = self._find_llt_executable()
        if not self._llt_exe:
            self._llt_available = False
            return False

        rc, out, _ = _run_hidden([self._llt_exe, "feature", "-l"], timeout=2.5)
        if rc != 0 or not out:
            rc, out, _ = _run_hidden([self._llt_exe, "feature", "--list"], timeout=2.5)

        if rc != 0 or not out:
            self._llt_available = False
            return False

        self._llt_available = True
        features = [line.strip() for line in out.splitlines() if line.strip()]
        self._llt_features.clear()

        for feat in features:
            low = feat.lower().replace("_", "-")
            self._llt_features[low] = feat

        # Query allowed values for key multi-value features
        for key in ("power-mode", "battery", "always-on-usb", "hybrid-mode", "instant-boot"):
            actual = self._llt_features.get(key)
            if not actual:
                continue
            v_rc, v_out, _ = _run_hidden([self._llt_exe, "feature", "set", actual, "-l"], timeout=2.5)
            if v_rc == 0 and v_out:
                vals = [v.strip() for v in re.split(r"[\r\n,]+", v_out) if v.strip()]
                self._llt_values[key] = vals

        # Build canonical available_modes list preserving Legion order
        pm_vals = [v.lower() for v in self._llt_values.get("power-mode", [])]
        modes: list[str] = []
        if not pm_vals or any("quiet" in v or "silent" in v for v in pm_vals):
            modes.append("quiet")
        if not pm_vals or any("balanc" in v for v in pm_vals):
            modes.append("balanced")
        if not pm_vals or any("perf" in v for v in pm_vals):
            modes.append("performance")
        if any("extreme" in v for v in pm_vals):
            modes.append("extreme")
        if any("god" in v or "custom" in v for v in pm_vals):
            modes.append("custom")
        self._cached_available_modes = modes or ["quiet", "balanced", "performance"]

        return True

    def _match_llt_value(self, feature_key: str, desired_aliases: list[str], default_value: str) -> str:
        allowed = self._llt_values.get(feature_key, [])
        for alias in desired_aliases:
            alias_low = alias.lower()
            for candidate in allowed:
                if candidate.lower() == alias_low:
                    return candidate
        for alias in desired_aliases:
            alias_low = alias.lower()
            for candidate in allowed:
                if alias_low in candidate.lower():
                    return candidate
        return default_value

    def get_windows_power_plan(self) -> tuple[str, str]:
        """Return (guid, friendly_name) of active Windows power scheme."""
        rc, out, _ = _run_hidden(["powercfg", "/getactivescheme"], timeout=2.5)
        if rc != 0 or not out:
            return self._cached_win_plan

        guid_match = GUID_RE.search(out)
        guid = guid_match.group(1).lower() if guid_match else ""
        known = {
            WIN_POWER_PLANS["quiet"]: "Экономия энергии",
            WIN_POWER_PLANS["balanced"]: "Сбалансированная",
            WIN_POWER_PLANS["performance"]: "Высокая производительность",
            WIN_POWER_PLANS["ultimate"]: "Максимальная производительность",
        }
        name_match = PLAN_NAME_RE.search(out)
        parsed_name = name_match.group(1).strip() if name_match else ""
        name = known.get(guid) or parsed_name or "Сбалансированная"

        self._cached_win_plan = (guid, name)
        return guid, name

    def _get_windows_overlay_mode(self) -> Optional[str]:
        if sys.platform != "win32":
            return None
        try:
            powrprof = ctypes.windll.powrprof
            guid_out = _GUID()
            res = powrprof.PowerGetEffectiveOverlayScheme(ctypes.byref(guid_out))
            if res != 0:
                return None
            raw_bytes = (
                guid_out.Data1.to_bytes(4, "big")
                + guid_out.Data2.to_bytes(2, "big")
                + guid_out.Data3.to_bytes(2, "big")
                + bytes(guid_out.Data4)
            )
            active_str = str(uuid.UUID(bytes=raw_bytes)).lower()
            for mode, overlay_guid in WIN_POWER_OVERLAYS.items():
                if active_str == overlay_guid:
                    return mode
        except Exception:
            return None
        return None

    def _set_windows_overlay_mode(self, mode: str) -> bool:
        if sys.platform != "win32":
            return False
        mapped = "performance" if mode in ("extreme", "custom") else mode
        overlay_guid = WIN_POWER_OVERLAYS.get(mapped)
        if not overlay_guid:
            return False
        try:
            powrprof = ctypes.windll.powrprof
            g = _GUID.from_string(overlay_guid)
            res = powrprof.PowerSetActiveOverlayScheme(ctypes.byref(g))
            return res == 0
        except Exception:
            return False

    def _list_windows_power_schemes(self) -> dict[str, str]:
        rc, out, _ = _run_hidden(["powercfg", "/list"], timeout=3.0)
        schemes: dict[str, str] = {}
        if rc != 0:
            return schemes
        for line in out.splitlines():
            gm = GUID_RE.search(line)
            if gm:
                guid = gm.group(1).lower()
                nm = PLAN_NAME_RE.search(line)
                schemes[guid] = nm.group(1).strip().lower() if nm else ""
        return schemes

    def _set_windows_power_plan(self, mode: str) -> tuple[bool, str]:
        win_mode = "performance" if mode in ("extreme", "custom") else mode
        schemes = self._list_windows_power_schemes()
        target_guid = WIN_POWER_PLANS.get(win_mode, WIN_POWER_PLANS["balanced"])

        if target_guid in schemes:
            rc, _, err = _run_hidden(["powercfg", "/setactive", target_guid])
            if rc == 0:
                self._set_windows_overlay_mode(win_mode)
                self._cached_mode = mode
                return True, f"План Windows переключён: {mode}"
            return False, f"Ошибка powercfg: {err}"

        keywords = {
            "quiet": ("power saver", "quiet", "экономия", "тихий", "silent"),
            "balanced": ("balanced", "сбалансирован", "balance"),
            "performance": ("high performance", "ultimate", "производител", "performance", "legion"),
        }
        for guid, name in schemes.items():
            if any(k in name for k in keywords.get(win_mode, ())):
                rc, _, _ = _run_hidden(["powercfg", "/setactive", guid])
                if rc == 0:
                    self._set_windows_overlay_mode(win_mode)
                    self._cached_mode = mode
                    return True, f"План Windows переключён: {name}"

        if self._set_windows_overlay_mode(win_mode):
            self._cached_mode = mode
            return True, f"Режим энергопотребления Windows установлен: {mode}"

        rc_dup, out_dup, _ = _run_hidden(["powercfg", "/duplicatescheme", target_guid])
        if rc_dup == 0:
            gm = GUID_RE.search(out_dup)
            if gm:
                rc_act, _, _ = _run_hidden(["powercfg", "/setactive", gm.group(1)])
                if rc_act == 0:
                    self._cached_mode = mode
                    return True, f"Создан и активирован план Windows: {mode}"

        return False, "Не удалось переключить план электропитания Windows"

    # --- Power Modes (Quiet / Balanced / Performance / Extreme / Custom) ---

    def set_power_mode(self, mode: str) -> tuple[bool, str, str]:
        normalized = mode.strip().lower()
        if normalized in ("balance", "normal", "auto"):
            normalized = "balanced"
        elif normalized in ("godmode", "god", "user"):
            normalized = "custom"
        elif normalized in ("turbo", "perf"):
            normalized = "performance"

        if normalized not in ("quiet", "balanced", "performance", "extreme", "custom"):
            return False, f"Неизвестный режим: {mode}", "none"

        if self._discover_llt():
            assert self._llt_exe is not None
            key = self._llt_features.get("power-mode", "power-mode")
            aliases = {
                "quiet": ["quiet", "silent"],
                "balanced": ["balance", "balanced"],
                "performance": ["performance"],
                "extreme": ["extreme", "performance"],
                "custom": ["godmode", "custom", "performance"],
            }[normalized]
            llt_val = self._match_llt_value("power-mode", aliases, aliases[0])

            rc, out, err = _run_hidden([self._llt_exe, "feature", "set", key, llt_val], timeout=4.0)
            if rc == 0:
                self._cached_mode = normalized
                labels = {
                    "quiet": "Тихий",
                    "balanced": "Сбалансированный",
                    "performance": "Производительность",
                    "extreme": "Экстремальный",
                    "custom": "Пользовательский",
                }
                return True, f"Режим Legion: {labels.get(normalized, llt_val)}", "llt"

            # Could fail if on battery for Extreme/Performance
            detail = err or out
            if detail:
                return False, f"LLT: {detail}", "llt"
            self._llt_available = False

        ok, msg = self._set_windows_power_plan(normalized)
        return ok, msg, "windows"

    # --- Battery Charging Modes (Conservation / Normal / Rapid Charge) ---

    def set_battery_mode(self, mode: str) -> tuple[bool, str]:
        if not self._discover_llt():
            return False, "Lenovo Legion Toolkit не запущен или CLI выключен"

        assert self._llt_exe is not None
        low = mode.strip().lower().replace("_", "").replace("-", "").replace(" ", "")
        if low in ("conservation", "80", "limit"):
            canonical, aliases, ru = "conservation", ["conservation"], "Консервация (80%)"
        elif low in ("rapidcharge", "rapid", "fast"):
            canonical, aliases, ru = "rapidcharge", ["rapidcharge", "rapid"], "Быстрая зарядка"
        elif low in ("normal", "standard", "100"):
            canonical, aliases, ru = "normal", ["normal"], "Обычная зарядка"
        else:
            return False, f"Неизвестный режим батареи: {mode}"

        key = self._llt_features.get("battery", "battery")
        val = self._match_llt_value("battery", aliases, aliases[0])
        rc, out, err = _run_hidden([self._llt_exe, "feature", "set", key, val], timeout=4.0)
        if rc == 0:
            self._cached_battery_mode = canonical
            self._cached_conservation = canonical == "conservation"
            return True, f"Режим батареи: {ru}"
        return False, f"Ошибка LLT CLI: {err or out or rc}"

    def set_conservation_mode(self, enabled: bool) -> tuple[bool, str]:
        return self.set_battery_mode("conservation" if enabled else "normal")

    # --- Generic LLT Feature Setter (HDR, OverDrive, Hybrid, Always-On USB, Locks, Night Charge) ---

    def set_feature(self, feature_name: str, value: Any) -> tuple[bool, str]:
        feat_key = feature_name.strip().lower().replace("_", "-")
        if feat_key == "win-key-lock":
            feat_key = "win-key"
        if feat_key not in LLT_FEATURE_LABELS:
            return False, f"Неизвестная функция LLT: {feature_name}"
        if feat_key == "battery":
            return self.set_battery_mode(str(value))

        if not self._discover_llt():
            return False, "Lenovo Legion Toolkit не запущен или CLI выключен"

        assert self._llt_exe is not None
        actual_key = self._llt_features.get(feat_key)
        if not actual_key:
            return False, f"Функция «{LLT_FEATURE_LABELS[feat_key]}» не поддерживается на этом ноутбуке"

        if isinstance(value, bool):
            str_val = "on" if value else "off"
        else:
            str_val = str(value).strip().lower()
            if str_val in ("true", "1"):
                str_val = "on"
            elif str_val in ("false", "0"):
                str_val = "off"

        matched_val = self._match_llt_value(feat_key, [str_val], str_val)
        rc, out, err = _run_hidden([self._llt_exe, "feature", "set", actual_key, matched_val], timeout=4.0)
        if rc == 0:
            if feat_key in BOOL_FEATURES:
                self._cached_ext[feat_key] = matched_val == "on"
            else:
                self._cached_ext[feat_key] = matched_val
            self._last_ext_poll = 0.0
            label = LLT_FEATURE_LABELS[feat_key]
            val_ru = "Вкл" if matched_val == "on" else ("Выкл" if matched_val == "off" else matched_val)
            return True, f"{label}: {val_ru}"

        return False, f"Ошибка LLT ({feat_key}): {err or out or rc}"

    # --- Keyboard Spectrum RGB Backlight ---

    def set_spectrum_profile(self, profile: int) -> tuple[bool, str]:
        if not self._discover_llt():
            return False, "Lenovo Legion Toolkit не запущен или CLI выключен"
        assert self._llt_exe is not None
        p = max(1, min(6, int(profile)))
        rc, out, err = _run_hidden([self._llt_exe, "spectrum", "profile", "set", str(p)], timeout=4.0)
        if rc == 0:
            self._cached_spectrum["profile"] = p
            return True, f"Подсветка клавиатуры: профиль {p}"
        return False, f"Ошибка Spectrum profile: {err or out or rc}"

    def set_spectrum_brightness(self, level: int) -> tuple[bool, str]:
        if not self._discover_llt():
            return False, "Lenovo Legion Toolkit не запущен или CLI выключен"
        assert self._llt_exe is not None
        lvl = max(0, min(9, int(level)))
        rc, out, err = _run_hidden([self._llt_exe, "spectrum", "brightness", "set", str(lvl)], timeout=4.0)
        if rc == 0:
            self._cached_spectrum["brightness"] = lvl
            return True, f"Яркость клавиатуры: {lvl}/9"
        return False, f"Ошибка Spectrum brightness: {err or out or rc}"

    # --- State Polling ---

    def _poll_extended_features(self) -> None:
        if not self._llt_available or not self._llt_exe:
            return
        keys_to_poll = (
            "battery-night-charge",
            "always-on-usb",
            "hybrid-mode",
            "instant-boot",
            "flip-to-start",
            "hdr",
            "over-drive",
            "microphone",
            "touchpad-lock",
            "fn-lock",
            "win-key",
        )
        for key in keys_to_poll:
            actual = self._llt_features.get(key)
            if not actual:
                continue
            rc, out, _ = _run_hidden([self._llt_exe, "feature", "get", actual], timeout=1.5)
            if rc == 0 and out:
                if key in BOOL_FEATURES:
                    self._cached_ext[key] = _parse_bool_str(out)
                else:
                    self._cached_ext[key] = out.strip().lower()

        # Spectrum RGB profile & brightness
        sp_rc, sp_out, _ = _run_hidden([self._llt_exe, "spectrum", "profile", "get"], timeout=1.5)
        if sp_rc == 0 and sp_out.strip().isdigit():
            self._cached_spectrum["profile"] = int(sp_out.strip())
        sb_rc, sb_out, _ = _run_hidden([self._llt_exe, "spectrum", "brightness", "get"], timeout=1.5)
        if sb_rc == 0 and sb_out.strip().isdigit():
            self._cached_spectrum["brightness"] = int(sb_out.strip())

    def get_state(self, force_refresh: bool = False) -> LegionState:
        now = time.monotonic()
        if force_refresh or (now - self._last_state_poll) >= 3.0:
            self._last_state_poll = now
            win_guid, win_name = self.get_windows_power_plan()
            llt_ok = self._discover_llt(force=force_refresh)

            if llt_ok and self._llt_exe:
                pm_key = self._llt_features.get("power-mode", "power-mode")
                rc, out, _ = _run_hidden([self._llt_exe, "feature", "get", pm_key], timeout=2.0)
                if rc == 0 and out:
                    low = out.strip().lower()
                    if "quiet" in low or "silent" in low:
                        self._cached_mode = "quiet"
                    elif "extreme" in low:
                        self._cached_mode = "extreme"
                    elif "god" in low or "custom" in low:
                        self._cached_mode = "custom"
                    elif "perf" in low:
                        self._cached_mode = "performance"
                    elif "balanc" in low:
                        self._cached_mode = "balanced"

                bat_key = self._llt_features.get("battery", "battery")
                b_rc, b_out, _ = _run_hidden([self._llt_exe, "feature", "get", bat_key], timeout=2.0)
                if b_rc == 0 and b_out:
                    b_low = b_out.strip().lower()
                    if "conserv" in b_low or "80" in b_low:
                        self._cached_battery_mode = "conservation"
                        self._cached_conservation = True
                    elif "rapid" in b_low or "fast" in b_low:
                        self._cached_battery_mode = "rapidcharge"
                        self._cached_conservation = False
                    else:
                        self._cached_battery_mode = "normal"
                        self._cached_conservation = False

                # Poll slower hardware toggles every 10s (or on force_refresh after a toggle)
                if force_refresh or (now - self._last_ext_poll) >= 10.0:
                    self._last_ext_poll = now
                    self._poll_extended_features()
            else:
                if win_guid == WIN_POWER_PLANS["quiet"]:
                    self._cached_mode = "quiet"
                elif win_guid in (WIN_POWER_PLANS["performance"], WIN_POWER_PLANS["ultimate"]):
                    self._cached_mode = "performance"
                else:
                    overlay = self._get_windows_overlay_mode()
                    self._cached_mode = overlay or "balanced"
                self._cached_battery_mode = None
                self._cached_conservation = None

        win_guid, win_name = self._cached_win_plan
        return LegionState(
            llt_available=self._llt_available,
            llt_path=self._llt_exe,
            power_mode=self._cached_mode,
            available_modes=list(self._cached_available_modes),
            power_mode_source="llt" if self._llt_available else "windows",
            battery_mode=self._cached_battery_mode,
            conservation_mode=self._cached_conservation,
            conservation_supported=self._llt_available,
            windows_power_plan=win_name,
            windows_power_guid=win_guid,
            battery_night_charge=self._cached_ext.get("battery-night-charge"),
            always_on_usb=self._cached_ext.get("always-on-usb"),
            hybrid_mode=self._cached_ext.get("hybrid-mode"),
            instant_boot=self._cached_ext.get("instant-boot"),
            flip_to_start=self._cached_ext.get("flip-to-start"),
            hdr=self._cached_ext.get("hdr"),
            over_drive=self._cached_ext.get("over-drive"),
            microphone=self._cached_ext.get("microphone"),
            touchpad_lock=self._cached_ext.get("touchpad-lock"),
            fn_lock=self._cached_ext.get("fn-lock"),
            win_key_lock=self._cached_ext.get("win-key"),
            spectrum_profile=self._cached_spectrum.get("profile"),
            spectrum_brightness=self._cached_spectrum.get("brightness"),
            supported_features=sorted(self._llt_features.keys()),
        )
