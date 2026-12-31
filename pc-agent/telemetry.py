"""Real-time Windows hardware telemetry collector for LegionLink.

Collects CPU, GPU (with P-state), RAM, Disk, Network, Battery (exact Wh, health %,
cycle count, discharge/charge W, and LLT battery temp via Win32 IOCTL + HWiNFO registry),
CPU/GPU fan RPMs, Display Hz/brightness, Audio, and full Lenovo Legion Toolkit state
without requiring Admin rights or spawning visible console windows.
"""

from __future__ import annotations

import ctypes
import ctypes.wintypes as wintypes
import json
import mmap
import platform
import re
import struct
import subprocess
import sys
import time
import urllib.request
from typing import TYPE_CHECKING, Any, Optional

import psutil

from legion_control import LegionController
from system_control import SystemController

if TYPE_CHECKING:
    from sensor_helpers import HelperAppManager

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0
ENUM_CURRENT_SETTINGS = -1


class _POINTL(ctypes.Structure):
    _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]


class _DEVMODEW(ctypes.Structure):
    _fields_ = [
        ("dmDeviceName", wintypes.WCHAR * 32),
        ("dmSpecVersion", wintypes.WORD),
        ("dmDriverVersion", wintypes.WORD),
        ("dmSize", wintypes.WORD),
        ("dmDriverExtra", wintypes.WORD),
        ("dmFields", wintypes.DWORD),
        ("dmPosition", _POINTL),
        ("dmDisplayOrientation", wintypes.DWORD),
        ("dmDisplayFixedOutput", wintypes.DWORD),
        ("dmColor", ctypes.c_short),
        ("dmDuplex", ctypes.c_short),
        ("dmYResolution", ctypes.c_short),
        ("dmTTOption", ctypes.c_short),
        ("dmCollate", ctypes.c_short),
        ("dmFormName", wintypes.WCHAR * 32),
        ("dmLogPixels", wintypes.WORD),
        ("dmBitsPerPel", wintypes.DWORD),
        ("dmPelsWidth", wintypes.DWORD),
        ("dmPelsHeight", wintypes.DWORD),
        ("dmDisplayFlags", wintypes.DWORD),
        ("dmDisplayFrequency", wintypes.DWORD),
        ("dmICMMethod", wintypes.DWORD),
        ("dmICMIntent", wintypes.DWORD),
        ("dmMediaType", wintypes.DWORD),
        ("dmDitherType", wintypes.DWORD),
        ("dmReserved1", wintypes.DWORD),
        ("dmReserved2", wintypes.DWORD),
        ("dmPanningWidth", wintypes.DWORD),
        ("dmPanningHeight", wintypes.DWORD),
    ]


class _WIN_GUID(ctypes.Structure):
    _fields_ = [
        ("Data1", wintypes.DWORD),
        ("Data2", wintypes.WORD),
        ("Data3", wintypes.WORD),
        ("Data4", ctypes.c_ubyte * 8),
    ]


class _SP_DEVICE_INTERFACE_DATA(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("InterfaceClassGuid", _WIN_GUID),
        ("Flags", wintypes.DWORD),
        ("Reserved", ctypes.c_void_p),
    ]


class _BATTERY_QUERY_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("BatteryTag", wintypes.ULONG),
        ("InformationLevel", wintypes.ULONG),
        ("AtRate", wintypes.LONG),
    ]


class _BATTERY_INFORMATION(ctypes.Structure):
    _fields_ = [
        ("Capabilities", wintypes.ULONG),
        ("Technology", ctypes.c_ubyte),
        ("Reserved", ctypes.c_ubyte * 3),
        ("Chemistry", ctypes.c_char * 4),
        ("DesignedCapacity", wintypes.ULONG),
        ("FullChargedCapacity", wintypes.ULONG),
        ("DefaultAlert1", wintypes.ULONG),
        ("DefaultAlert2", wintypes.ULONG),
        ("CriticalBias", wintypes.ULONG),
        ("CycleCount", wintypes.ULONG),
    ]


class _BATTERY_WAIT_STATUS(ctypes.Structure):
    _fields_ = [
        ("BatteryTag", wintypes.ULONG),
        ("Timeout", wintypes.ULONG),
        ("PowerState", wintypes.ULONG),
        ("LowCapacity", wintypes.ULONG),
        ("HighCapacity", wintypes.ULONG),
    ]


class _BATTERY_STATUS(ctypes.Structure):
    _fields_ = [
        ("PowerState", wintypes.ULONG),
        ("Capacity", wintypes.ULONG),
        ("Voltage", wintypes.ULONG),
        ("Rate", wintypes.LONG),
    ]


def _read_cpu_name() -> str:
    if sys.platform == "win32":
        try:
            import winreg

            with winreg.OpenKey(
                winreg.HKEY_LOCAL_MACHINE,
                r"HARDWARE\DESCRIPTION\System\CentralProcessor\0",
            ) as key:
                name, _ = winreg.QueryValueEx(key, "ProcessorNameString")
                if name:
                    return re.sub(r"\s+", " ", str(name)).strip()
        except Exception:
            pass
    return platform.processor() or "CPU"


def _get_display_info() -> dict[str, Any]:
    if sys.platform != "win32":
        return {"refresh_rate_hz": None, "width": None, "height": None}
    try:
        devmode = _DEVMODEW()
        devmode.dmSize = ctypes.sizeof(_DEVMODEW)
        ok = ctypes.windll.user32.EnumDisplaySettingsW(None, ENUM_CURRENT_SETTINGS, ctypes.byref(devmode))
        if ok:
            return {
                "refresh_rate_hz": int(devmode.dmDisplayFrequency),
                "width": int(devmode.dmPelsWidth),
                "height": int(devmode.dmPelsHeight),
            }
    except Exception:
        pass
    return {"refresh_rate_hz": None, "width": None, "height": None}


def _parse_float(value: Any) -> Optional[float]:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    match = re.search(r"-?\d+(?:[.,]\d+)?", str(value))
    if not match:
        return None
    try:
        return float(match.group(0).replace(",", "."))
    except ValueError:
        return None


def _read_llt_hwinfo_registry() -> dict[str, Optional[float]]:
    """Read live CPU Fan RPM, GPU Fan RPM, and Battery Temp written by Lenovo Legion Toolkit
    into HKCU\\Software\\HWiNFO64\\Sensors\\Custom\\Lenovo Legion Toolkit (no Admin needed).
    """
    result: dict[str, Optional[float]] = {
        "cpu_fan_rpm": None,
        "gpu_fan_rpm": None,
        "battery_temp_c": None,
    }
    if sys.platform != "win32":
        return result
    try:
        import winreg

        base_path = r"Software\HWiNFO64\Sensors\Custom\Lenovo Legion Toolkit"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, base_path) as root_key:
            idx = 0
            while True:
                try:
                    sub_name = winreg.EnumKey(root_key, idx)
                    idx += 1
                except OSError:
                    break
                try:
                    with winreg.OpenKey(root_key, sub_name) as sub_key:
                        sensor_name, _ = winreg.QueryValueEx(sub_key, "Name")
                        raw_val, _ = winreg.QueryValueEx(sub_key, "Value")
                        val = _parse_float(raw_val)
                        if val is None:
                            continue
                        low = str(sensor_name).lower()
                        if "cpu fan" in low:
                            result["cpu_fan_rpm"] = round(val)
                        elif "gpu fan" in low:
                            result["gpu_fan_rpm"] = round(val)
                        elif "battery temp" in low:
                            if 0.0 <= val <= 90.0:
                                result["battery_temp_c"] = round(val, 1)
                except OSError:
                    continue
    except OSError:
        pass
    return result


def _read_battery_ioctl() -> dict[str, Any]:
    """Read exact Battery Wh capacities, Health %, Cycle Count, Voltage, and W rate via Win32 IOCTL (no Admin)."""
    out_data: dict[str, Any] = {
        "design_wh": None,
        "full_charge_wh": None,
        "current_wh": None,
        "health_percent": None,
        "cycle_count": None,
        "voltage_v": None,
        "charge_rate_w": None,
        "charging": None,
    }
    if sys.platform != "win32":
        return out_data

    setupapi = ctypes.windll.setupapi
    kernel32 = ctypes.windll.kernel32
    setupapi.SetupDiGetClassDevsW.restype = ctypes.c_void_p
    setupapi.SetupDiGetClassDevsW.argtypes = [ctypes.POINTER(_WIN_GUID), wintypes.LPCWSTR, wintypes.HWND, wintypes.DWORD]
    setupapi.SetupDiEnumDeviceInterfaces.argtypes = [
        ctypes.c_void_p, ctypes.c_void_p, ctypes.POINTER(_WIN_GUID), wintypes.DWORD, ctypes.POINTER(_SP_DEVICE_INTERFACE_DATA)
    ]
    setupapi.SetupDiGetDeviceInterfaceDetailW.argtypes = [
        ctypes.c_void_p, ctypes.POINTER(_SP_DEVICE_INTERFACE_DATA), ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p
    ]
    setupapi.SetupDiDestroyDeviceInfoList.argtypes = [ctypes.c_void_p]

    kernel32.CreateFileW.restype = ctypes.c_void_p
    kernel32.CreateFileW.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p
    ]
    kernel32.DeviceIoControl.argtypes = [
        ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p
    ]
    kernel32.CloseHandle.argtypes = [ctypes.c_void_p]

    guid_battery = _WIN_GUID(
        0x72631E54, 0x78A4, 0x11D0,
        (ctypes.c_ubyte * 8)(0xBC, 0xF7, 0x00, 0xAA, 0x00, 0xB7, 0xB3, 0x2A),
    )

    hdev = setupapi.SetupDiGetClassDevsW(ctypes.byref(guid_battery), None, None, 0x12)
    invalid_handle = ctypes.c_void_p(-1).value
    if not hdev or hdev == invalid_handle:
        return out_data

    try:
        did = _SP_DEVICE_INTERFACE_DATA()
        did.cbSize = ctypes.sizeof(did)
        if not setupapi.SetupDiEnumDeviceInterfaces(hdev, None, ctypes.byref(guid_battery), 0, ctypes.byref(did)):
            return out_data

        req_size = wintypes.DWORD(0)
        setupapi.SetupDiGetDeviceInterfaceDetailW(hdev, ctypes.byref(did), None, 0, ctypes.byref(req_size), None)
        if req_size.value <= 4:
            return out_data

        buf = ctypes.create_string_buffer(req_size.value)
        ctypes.cast(buf, ctypes.POINTER(wintypes.DWORD))[0] = 8 if ctypes.sizeof(ctypes.c_void_p) == 8 else 6
        if not setupapi.SetupDiGetDeviceInterfaceDetailW(hdev, ctypes.byref(did), buf, req_size.value, ctypes.byref(req_size), None):
            return out_data

        dev_path = ctypes.wstring_at(ctypes.addressof(buf) + 4)
        hbat = kernel32.CreateFileW(dev_path, 0xC0000000, 3, None, 3, 0x80, None)
        if not hbat or hbat == invalid_handle:
            hbat = kernel32.CreateFileW(dev_path, 0x80000000, 3, None, 3, 0x80, None)
        if not hbat or hbat == invalid_handle:
            return out_data

        try:
            wait_val = wintypes.ULONG(0)
            bat_tag = wintypes.ULONG(0)
            bytes_ret = wintypes.DWORD(0)
            if not kernel32.DeviceIoControl(hbat, 0x294040, ctypes.byref(wait_val), 4, ctypes.byref(bat_tag), 4, ctypes.byref(bytes_ret), None):
                return out_data

            bqi = _BATTERY_QUERY_INFORMATION(bat_tag.value, 0, 0)
            bi = _BATTERY_INFORMATION()
            if kernel32.DeviceIoControl(hbat, 0x294044, ctypes.byref(bqi), ctypes.sizeof(bqi), ctypes.byref(bi), ctypes.sizeof(bi), ctypes.byref(bytes_ret), None):
                if bi.DesignedCapacity > 0:
                    out_data["design_wh"] = round(bi.DesignedCapacity / 1000.0, 2)
                if bi.FullChargedCapacity > 0:
                    out_data["full_charge_wh"] = round(bi.FullChargedCapacity / 1000.0, 2)
                if bi.DesignedCapacity > 0 and bi.FullChargedCapacity > 0:
                    out_data["health_percent"] = round((bi.FullChargedCapacity / bi.DesignedCapacity) * 100.0, 2)
                if bi.CycleCount > 0:
                    out_data["cycle_count"] = int(bi.CycleCount)

            bws = _BATTERY_WAIT_STATUS(bat_tag.value, 0, 0, 0, 0)
            bs = _BATTERY_STATUS()
            if kernel32.DeviceIoControl(hbat, 0x29404C, ctypes.byref(bws), ctypes.sizeof(bws), ctypes.byref(bs), ctypes.sizeof(bs), ctypes.byref(bytes_ret), None):
                if bs.Capacity != 0xFFFFFFFF:
                    out_data["current_wh"] = round(bs.Capacity / 1000.0, 2)
                if bs.Voltage != 0xFFFFFFFF and bs.Voltage > 0:
                    out_data["voltage_v"] = round(bs.Voltage / 1000.0, 2)
                # PowerState bit 0x4 = BATTERY_CHARGING, bit 0x2 = BATTERY_DISCHARGING
                out_data["charging"] = bool(bs.PowerState & 0x4)
                if bs.Rate != -0x80000000 and abs(bs.Rate) < 500000:
                    out_data["charge_rate_w"] = round(bs.Rate / 1000.0, 2)
        finally:
            kernel32.CloseHandle(hbat)
    except Exception:
        pass
    finally:
        setupapi.SetupDiDestroyDeviceInfoList(hdev)

    return out_data


def _read_hwinfo_shared_memory() -> tuple[Optional[float], Optional[float]]:
    """Read CPU/GPU temps from HWiNFO64 Shared Memory (Global\\HWiNFO_SENS_SM2) if running."""
    if sys.platform != "win32":
        return None, None
    try:
        mm = mmap.mmap(-1, 44, tagname=r"Global\HWiNFO_SENS_SM2", access=mmap.ACCESS_READ)
        try:
            hdr = mm.read(44)
        finally:
            mm.close()
        sig, _ver, _rev, _poll, _s_off, _s_sz, _s_num, r_off, r_sz, r_num = struct.unpack("<4sIIqIIIIII", hdr)
        if sig != b"HWiS" or r_num == 0 or r_sz < 280 or r_num > 4096:
            return None, None

        total_sz = r_off + r_sz * r_num
        mm2 = mmap.mmap(-1, total_sz, tagname=r"Global\HWiNFO_SENS_SM2", access=mmap.ACCESS_READ)
        try:
            cpu_cands: list[tuple[int, float]] = []
            gpu_cands: list[tuple[int, float]] = []
            for i in range(r_num):
                pos = r_off + i * r_sz
                mm2.seek(pos)
                rec = mm2.read(r_sz)
                if len(rec) < 280:
                    continue
                t_type = struct.unpack_from("<I", rec, 0)[0]
                if t_type != 1:  # SENSOR_TYPE_TEMP = 1
                    continue
                label = rec[12:140].split(b"\x00", 1)[0].decode("latin1", errors="ignore").lower()
                val = struct.unpack_from("<d", rec, 284)[0]
                if not (10.0 <= val <= 120.0):
                    continue
                if "cpu package" in label or "core max" in label:
                    cpu_cands.append((100, val))
                elif "cpu (tctl" in label or "core temperatures" in label:
                    cpu_cands.append((90, val))
                elif "gpu temperature" in label:
                    gpu_cands.append((100, val))
            cpu_t = sorted(cpu_cands, key=lambda x: x[0], reverse=True)[0][1] if cpu_cands else None
            gpu_t = sorted(gpu_cands, key=lambda x: x[0], reverse=True)[0][1] if gpu_cands else None
            return cpu_t, gpu_t
        finally:
            mm2.close()
    except Exception:
        return None, None


class TelemetryCollector:
    """Collects full system telemetry snapshots suitable for 1.5s WebSocket streaming."""

    def __init__(
        self,
        legion: LegionController,
        system: SystemController,
        lhm_url: str = "http://127.0.0.1:8085/data.json",
        helpers: Optional["HelperAppManager"] = None,
    ) -> None:
        self.legion = legion
        self.system = system
        self.lhm_url = lhm_url
        self.helpers = helpers
        self.cpu_name = _read_cpu_name()

        psutil.cpu_percent(interval=None)

        self._lhm_http_next_try: float = 0.0
        self._hwinfo_sm_next_try: float = 0.0
        self._wmi_lhm_next_try: float = 0.0
        self._wmi_ohm_next_try: float = 0.0
        self._wmi_acpi_next_try: float = 0.0
        self._nvml_ready: bool = False
        self._nvml_next_try: float = 0.0
        self._nvml_module = None
        self._init_nvml()

        self._last_net_io = psutil.net_io_counters()
        self._last_net_ts = time.monotonic()
        self._cached_brightness: Optional[int] = None
        self._brightness_next_try: float = 0.0
        self._cached_hz_list: list[int] = []
        self._hz_next_try: float = 0.0
        self._cached_helpers: dict[str, Any] = {}
        self._helpers_next_try: float = 0.0

    def reset_sensor_backoffs(self) -> None:
        """Called after launching helper apps so new sensors are picked up immediately."""
        self._lhm_http_next_try = 0.0
        self._hwinfo_sm_next_try = 0.0
        self._wmi_lhm_next_try = 0.0
        self._wmi_ohm_next_try = 0.0
        self._wmi_acpi_next_try = 0.0
        self._helpers_next_try = 0.0

    def _init_nvml(self) -> None:
        now = time.monotonic()
        if now < self._nvml_next_try:
            return
        try:
            import pynvml

            pynvml.nvmlInit()
            self._nvml_module = pynvml
            self._nvml_ready = True
        except Exception:
            self._nvml_ready = False
            self._nvml_next_try = now + 30.0

    # --- CPU & LHM Sensor Readers ---

    def _read_lhm_http(self) -> tuple[Optional[float], Optional[float], str]:
        now = time.monotonic()
        if not self.lhm_url or now < self._lhm_http_next_try:
            return None, None, ""
        try:
            req = urllib.request.Request(self.lhm_url, headers={"User-Agent": "LegionLink/2.1"})
            with urllib.request.urlopen(req, timeout=0.35) as resp:
                tree = json.loads(resp.read().decode("utf-8"))
        except Exception:
            self._lhm_http_next_try = now + 20.0
            return None, None, ""

        cpu_candidates: list[tuple[int, float]] = []
        gpu_candidates: list[tuple[int, float]] = []

        def walk(node: dict[str, Any], path: str = "") -> None:
            text = str(node.get("Text", ""))
            cur_path = f"{path}/{text}".lower()
            val_str = str(node.get("Value", ""))
            if "°c" in val_str.lower() or " c" in val_str.lower():
                temp = _parse_float(val_str)
                if temp is not None and 10.0 <= temp <= 120.0:
                    if "intel" in cur_path or "amd ryzen" in cur_path or "/cpu" in cur_path:
                        if "package" in text.lower():
                            cpu_candidates.append((100, temp))
                        elif "core max" in text.lower():
                            cpu_candidates.append((95, temp))
                        elif "core average" in text.lower() or "tctl" in text.lower() or "tdie" in text.lower():
                            cpu_candidates.append((90, temp))
                        elif "core" in text.lower():
                            cpu_candidates.append((50, temp))
                    elif "nvidia" in cur_path or "geforce" in cur_path or "rtx" in cur_path:
                        if "gpu core" in text.lower():
                            gpu_candidates.append((100, temp))
                        elif "hot spot" not in text.lower():
                            gpu_candidates.append((70, temp))
            for child in node.get("Children", []) or []:
                if isinstance(child, dict):
                    walk(child, cur_path)

        if isinstance(tree, dict):
            walk(tree)

        cpu_temp = sorted(cpu_candidates, key=lambda x: x[0], reverse=True)[0][1] if cpu_candidates else None
        gpu_temp = sorted(gpu_candidates, key=lambda x: x[0], reverse=True)[0][1] if gpu_candidates else None
        return cpu_temp, gpu_temp, "LibreHardwareMonitor HTTP"

    def _read_wmi_hwm(self, namespace: str) -> tuple[Optional[float], Optional[float]]:
        if sys.platform != "win32":
            return None, None
        try:
            import pythoncom
            import wmi

            pythoncom.CoInitialize()
            try:
                conn = wmi.WMI(namespace=namespace)
                sensors = conn.Sensor(SensorType="Temperature")
                cpu_cands: list[tuple[int, float]] = []
                gpu_cands: list[tuple[int, float]] = []
                for s in sensors:
                    name = str(getattr(s, "Name", "") or "")
                    ident = str(getattr(s, "Identifier", "") or "").lower()
                    val = _parse_float(getattr(s, "Value", None))
                    if val is None or not (10.0 <= val <= 120.0):
                        continue
                    low = name.lower()
                    if "cpu" in ident or "intelcpu" in ident or "amdcpu" in ident:
                        if "package" in low:
                            cpu_cands.append((100, val))
                        elif "core max" in low:
                            cpu_cands.append((95, val))
                        elif "core average" in low or "tctl" in low or "tdie" in low:
                            cpu_cands.append((90, val))
                        elif "core" in low:
                            cpu_cands.append((50, val))
                    elif "gpu-nvidia" in ident or "nvidiagpu" in ident:
                        if "gpu core" in low:
                            gpu_cands.append((100, val))
                        elif "hot spot" not in low:
                            gpu_cands.append((70, val))

                cpu_t = sorted(cpu_cands, key=lambda x: x[0], reverse=True)[0][1] if cpu_cands else None
                gpu_t = sorted(gpu_cands, key=lambda x: x[0], reverse=True)[0][1] if gpu_cands else None
                return cpu_t, gpu_t
            finally:
                pythoncom.CoUninitialize()
        except Exception:
            return None, None

    def _read_wmi_acpi_temp(self) -> Optional[float]:
        if sys.platform != "win32":
            return None
        try:
            import pythoncom
            import wmi

            pythoncom.CoInitialize()
            try:
                try:
                    w = wmi.WMI(namespace=r"root\WMI")
                    zones = w.MSAcpi_ThermalZoneTemperature()
                    temps: list[float] = []
                    for z in zones:
                        raw = getattr(z, "CurrentTemperature", None)
                        if raw:
                            c = (float(raw) / 10.0) - 273.15
                            if 15.0 <= c <= 115.0:
                                temps.append(c)
                    if temps:
                        return round(max(temps), 1)
                except Exception:
                    pass

                w2 = wmi.WMI(namespace=r"root\CIMV2")
                zones2 = w2.Win32_PerfFormattedData_Counters_ThermalZoneInformation()
                temps2: list[float] = []
                for z in zones2:
                    raw_hp = getattr(z, "HighPrecisionTemperature", None)
                    raw_k = getattr(z, "Temperature", None)
                    c: Optional[float] = None
                    if raw_hp and float(raw_hp) > 1000:
                        c = (float(raw_hp) / 10.0) - 273.15
                    elif raw_k and float(raw_k) > 200:
                        c = float(raw_k) - 273.15
                    if c is not None and 15.0 <= c <= 115.0:
                        temps2.append(c)
                if temps2:
                    return round(max(temps2), 1)
            finally:
                pythoncom.CoUninitialize()
        except Exception:
            return None
        return None

    def _collect_cpu_temp(self) -> tuple[Optional[float], Optional[float], str]:
        now = time.monotonic()

        # 1. LibreHardwareMonitor HTTP server
        cpu_t, gpu_t, src = self._read_lhm_http()
        if cpu_t is not None:
            return round(cpu_t, 1), (round(gpu_t, 1) if gpu_t is not None else None), src

        # 2. HWiNFO64 Shared Memory
        if now >= self._hwinfo_sm_next_try:
            cpu_t, gpu_t = _read_hwinfo_shared_memory()
            if cpu_t is not None:
                return round(cpu_t, 1), (round(gpu_t, 1) if gpu_t is not None else None), "HWiNFO64"
            self._hwinfo_sm_next_try = now + 20.0

        # 3. LibreHardwareMonitor WMI
        if now >= self._wmi_lhm_next_try:
            cpu_t, gpu_t = self._read_wmi_hwm(r"root\LibreHardwareMonitor")
            if cpu_t is not None:
                return round(cpu_t, 1), (round(gpu_t, 1) if gpu_t is not None else None), "LibreHardwareMonitor WMI"
            self._wmi_lhm_next_try = now + 30.0

        # 4. OpenHardwareMonitor WMI
        if now >= self._wmi_ohm_next_try:
            cpu_t, gpu_t = self._read_wmi_hwm(r"root\OpenHardwareMonitor")
            if cpu_t is not None:
                return round(cpu_t, 1), (round(gpu_t, 1) if gpu_t is not None else None), "OpenHardwareMonitor WMI"
            self._wmi_ohm_next_try = now + 30.0

        # 5. Windows WMI ThermalZone fallback
        if now >= self._wmi_acpi_next_try:
            cpu_t = self._read_wmi_acpi_temp()
            if cpu_t is not None:
                return round(cpu_t, 1), None, "Windows ThermalZone"
            self._wmi_acpi_next_try = now + 60.0

        return None, None, "unavailable"

    # --- NVIDIA GPU Reader ---

    def _collect_gpu(self, fallback_temp: Optional[float] = None) -> dict[str, Any]:
        if not self._nvml_ready:
            self._init_nvml()

        if self._nvml_ready and self._nvml_module is not None:
            try:
                nv = self._nvml_module
                count = nv.nvmlDeviceGetCount()
                if count > 0:
                    handle = nv.nvmlDeviceGetHandleByIndex(0)
                    raw_name = nv.nvmlDeviceGetName(handle)
                    name = raw_name.decode("utf-8") if isinstance(raw_name, bytes) else str(raw_name)
                    util = nv.nvmlDeviceGetUtilizationRates(handle)
                    temp = nv.nvmlDeviceGetTemperature(handle, nv.NVML_TEMPERATURE_GPU)
                    mem = nv.nvmlDeviceGetMemoryInfo(handle)
                    power_w: Optional[float] = None
                    power_limit_w: Optional[float] = None
                    clock_mhz: Optional[int] = None
                    pstate: Optional[str] = None
                    try:
                        power_w = round(nv.nvmlDeviceGetPowerUsage(handle) / 1000.0, 1)
                    except Exception:
                        pass
                    try:
                        power_limit_w = round(nv.nvmlDeviceGetEnforcedPowerLimit(handle) / 1000.0, 0)
                    except Exception:
                        pass
                    try:
                        clock_mhz = int(nv.nvmlDeviceGetClockInfo(handle, nv.NVML_CLOCK_GRAPHICS))
                    except Exception:
                        pass
                    try:
                        ps = int(nv.nvmlDeviceGetPerformanceState(handle))
                        pstate = f"P{ps}"
                    except Exception:
                        pass

                    vram_used_gb = round(mem.used / (1024 ** 3), 2)
                    vram_total_gb = round(mem.total / (1024 ** 3), 2)
                    vram_pct = round((mem.used / mem.total) * 100.0, 1) if mem.total else 0.0
                    return {
                        "available": True,
                        "name": name,
                        "usage_percent": float(util.gpu),
                        "temperature_c": float(temp),
                        "vram_used_gb": vram_used_gb,
                        "vram_total_gb": vram_total_gb,
                        "vram_percent": vram_pct,
                        "power_w": power_w,
                        "power_limit_w": power_limit_w,
                        "clock_mhz": clock_mhz,
                        "pstate": pstate,
                        "source": "pynvml",
                    }
            except Exception:
                self._nvml_ready = False
                self._nvml_next_try = time.monotonic() + 15.0

        # Fallback: nvidia-smi CLI
        nvidia_smi_bin = "nvidia-smi"
        for candidate in (
            r"C:\Windows\System32\nvidia-smi.exe",
            r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe",
        ):
            if sys.platform == "win32" and __import__("os").path.isfile(candidate):
                nvidia_smi_bin = candidate
                break
        try:
            proc = subprocess.run(
                [
                    nvidia_smi_bin,
                    "--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw,power.limit,clocks.current.graphics,pstate",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                text=True,
                timeout=4.0,
                creationflags=CREATE_NO_WINDOW,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                parts = [p.strip() for p in proc.stdout.strip().splitlines()[0].split(",")]
                if len(parts) >= 5:
                    name = parts[0]
                    usage = _parse_float(parts[1]) or 0.0
                    temp = _parse_float(parts[2])
                    mem_used_mb = _parse_float(parts[3]) or 0.0
                    mem_total_mb = _parse_float(parts[4]) or 0.0
                    power_w = _parse_float(parts[5]) if len(parts) > 5 else None
                    power_lim = _parse_float(parts[6]) if len(parts) > 6 else None
                    clock_mhz = _parse_float(parts[7]) if len(parts) > 7 else None
                    pstate = parts[8] if len(parts) > 8 and parts[8].startswith("P") else None
                    vram_pct = round((mem_used_mb / mem_total_mb) * 100.0, 1) if mem_total_mb > 0 else 0.0
                    return {
                        "available": True,
                        "name": name,
                        "usage_percent": round(usage, 1),
                        "temperature_c": round(temp, 1) if temp is not None else fallback_temp,
                        "vram_used_gb": round(mem_used_mb / 1024.0, 2),
                        "vram_total_gb": round(mem_total_mb / 1024.0, 2),
                        "vram_percent": vram_pct,
                        "power_w": round(power_w, 1) if power_w is not None else None,
                        "power_limit_w": round(power_lim, 0) if power_lim is not None else None,
                        "clock_mhz": int(clock_mhz) if clock_mhz is not None else None,
                        "pstate": pstate,
                        "source": "nvidia-smi",
                    }
        except Exception:
            pass

        return {
            "available": False,
            "name": "NVIDIA GPU (Сон / Hybrid iGPU)",
            "usage_percent": 0.0,
            "temperature_c": fallback_temp,
            "vram_used_gb": 0.0,
            "vram_total_gb": 0.0,
            "vram_percent": 0.0,
            "power_w": None,
            "power_limit_w": None,
            "clock_mhz": None,
            "pstate": None,
            "source": "inactive",
        }

    # --- Battery & Power Adapter Detection ---

    def _collect_battery(self, battery_temp_c: Optional[float] = None) -> dict[str, Any]:
        batt = psutil.sensors_battery()
        if batt is None:
            return {
                "present": False,
                "percent": 100,
                "plugged_in": True,
                "charging": False,
                "power_source": "ac_300w",
                "power_source_label": "От сети (AC)",
                "time_left_min": None,
                "charge_rate_w": None,
                "temperature_c": battery_temp_c,
                "current_wh": None,
                "full_charge_wh": None,
                "design_wh": None,
                "health_percent": None,
                "cycle_count": None,
                "voltage_v": None,
            }

        percent = int(round(batt.percent))
        plugged = bool(batt.power_plugged)
        secs_left = batt.secsleft
        time_left_min: Optional[int] = None
        if not plugged and secs_left not in (psutil.POWER_TIME_UNLIMITED, psutil.POWER_TIME_UNKNOWN) and secs_left > 0:
            time_left_min = int(secs_left // 60)

        ioctl = _read_battery_ioctl()
        charging = bool(ioctl["charging"]) if ioctl["charging"] is not None else (plugged and percent < 100)
        charge_rate_w = ioctl["charge_rate_w"]

        if not plugged:
            power_source = "battery"
            power_label = "От батареи"
        else:
            is_slow_pd = charge_rate_w is not None and charge_rate_w < -1.0
            if is_slow_pd:
                power_source = "usb_c"
                power_label = "Type-C (PD)"
            else:
                power_source = "ac_300w"
                power_label = "От сети (AC)"

        return {
            "present": True,
            "percent": max(0, min(100, percent)),
            "plugged_in": plugged,
            "charging": charging,
            "power_source": power_source,
            "power_source_label": power_label,
            "time_left_min": time_left_min,
            "charge_rate_w": charge_rate_w,
            "temperature_c": battery_temp_c,
            "current_wh": ioctl["current_wh"],
            "full_charge_wh": ioctl["full_charge_wh"],
            "design_wh": ioctl["design_wh"],
            "health_percent": ioctl["health_percent"],
            "cycle_count": ioctl["cycle_count"],
            "voltage_v": ioctl["voltage_v"],
        }

    # --- Full Snapshot ---

    def collect(self, force_state_refresh: bool = False) -> dict[str, Any]:
        cpu_usage = round(float(psutil.cpu_percent(interval=None)), 1)
        cpu_freq = psutil.cpu_freq()
        cpu_temp, lhm_gpu_temp, cpu_temp_source = self._collect_cpu_temp()

        llt_sensors = _read_llt_hwinfo_registry()
        gpu = self._collect_gpu(fallback_temp=lhm_gpu_temp)

        vm = psutil.virtual_memory()
        ram = {
            "used_gb": round(vm.used / (1024 ** 3), 2),
            "total_gb": round(vm.total / (1024 ** 3), 2),
            "available_gb": round(vm.available / (1024 ** 3), 2),
            "percent": round(float(vm.percent), 1),
        }

        battery = self._collect_battery(battery_temp_c=llt_sensors["battery_temp_c"])
        display = _get_display_info()
        now_m = time.monotonic()
        if force_state_refresh or now_m >= self._brightness_next_try:
            self._cached_brightness = self.system.get_brightness()
            self._brightness_next_try = now_m + 6.0
        if force_state_refresh or now_m >= self._hz_next_try or not self._cached_hz_list:
            self._cached_hz_list = self.system.get_supported_refresh_rates()
            self._hz_next_try = now_m + 30.0
        display["brightness"] = self._cached_brightness
        display["available_hz"] = self._cached_hz_list

        disk: dict[str, Any] = {"used_gb": 0.0, "total_gb": 0.0, "free_gb": 0.0, "percent": 0.0}
        try:
            du = psutil.disk_usage("C:\\" if sys.platform == "win32" else "/")
            disk = {
                "used_gb": round(du.used / (1024 ** 3), 1),
                "total_gb": round(du.total / (1024 ** 3), 1),
                "free_gb": round(du.free / (1024 ** 3), 1),
                "percent": round(float(du.percent), 1),
            }
        except Exception:
            pass

        net_rx_kbps = 0.0
        net_tx_kbps = 0.0
        try:
            cur_io = psutil.net_io_counters()
            dt = max(0.2, now_m - self._last_net_ts)
            if cur_io and self._last_net_io:
                net_rx_kbps = round(max(0.0, (cur_io.bytes_recv - self._last_net_io.bytes_recv) / 1024.0 / dt), 1)
                net_tx_kbps = round(max(0.0, (cur_io.bytes_sent - self._last_net_io.bytes_sent) / 1024.0 / dt), 1)
            self._last_net_io = cur_io
            self._last_net_ts = now_m
        except Exception:
            pass

        uptime_sec = int(max(0.0, time.time() - psutil.boot_time()))
        legion_state = self.legion.get_state(force_refresh=force_state_refresh)
        vol_pct, vol_muted = self.system.get_audio_state()
        shutdown_rem = self.system.get_shutdown_remaining_sec()

        if self.helpers is not None and (force_state_refresh or now_m >= self._helpers_next_try):
            self._cached_helpers = self.helpers.get_status()
            self._helpers_next_try = now_m + 10.0

        return {
            "cpu": {
                "name": self.cpu_name,
                "usage_percent": cpu_usage,
                "temperature_c": cpu_temp,
                "temp_source": cpu_temp_source,
                "freq_mhz": int(round(cpu_freq.current)) if cpu_freq else None,
                "cores_physical": psutil.cpu_count(logical=False),
                "cores_logical": psutil.cpu_count(logical=True),
            },
            "gpu": gpu,
            "fans": {
                "cpu_rpm": llt_sensors["cpu_fan_rpm"],
                "gpu_rpm": llt_sensors["gpu_fan_rpm"],
            },
            "ram": ram,
            "disk": disk,
            "network": {
                "rx_kbps": net_rx_kbps,
                "tx_kbps": net_tx_kbps,
            },
            "battery": battery,
            "display": display,
            "power": {
                "windows_plan": legion_state.windows_power_plan,
                "power_mode": legion_state.power_mode,
                "available_modes": legion_state.available_modes,
                "power_mode_source": legion_state.power_mode_source,
                "llt_available": legion_state.llt_available,
                "battery_mode": legion_state.battery_mode,
                "conservation_mode": legion_state.conservation_mode,
                "conservation_supported": legion_state.conservation_supported,
            },
            "legion": {
                "battery_night_charge": legion_state.battery_night_charge,
                "always_on_usb": legion_state.always_on_usb,
                "hybrid_mode": legion_state.hybrid_mode,
                "instant_boot": legion_state.instant_boot,
                "flip_to_start": legion_state.flip_to_start,
                "hdr": legion_state.hdr,
                "over_drive": legion_state.over_drive,
                "microphone": legion_state.microphone,
                "touchpad_lock": legion_state.touchpad_lock,
                "fn_lock": legion_state.fn_lock,
                "win_key_lock": legion_state.win_key_lock,
                "spectrum_profile": legion_state.spectrum_profile,
                "spectrum_brightness": legion_state.spectrum_brightness,
                "supported_features": legion_state.supported_features,
            },
            "helpers": self._cached_helpers,
            "audio": {
                "volume": vol_pct,
                "muted": vol_muted,
            },
            "system": {
                "shutdown_remaining_sec": shutdown_rem,
                "uptime_sec": uptime_sec,
            },
        }
