"""Windows system controls: audio volume, media playback, lock, sleep, and timed shutdown."""

from __future__ import annotations

import ctypes
import subprocess
import sys
import time
from typing import Optional

CREATE_NO_WINDOW = 0x08000000 if sys.platform == "win32" else 0

# Win32 Virtual Key Codes
VK_VOLUME_MUTE = 0xAD
VK_VOLUME_DOWN = 0xAE
VK_VOLUME_UP = 0xAF
VK_MEDIA_NEXT_TRACK = 0xB0
VK_MEDIA_PREV_TRACK = 0xB1
VK_MEDIA_STOP = 0xB2
VK_MEDIA_PLAY_PAUSE = 0xB3
KEYEVENTF_KEYUP = 0x0002


def _send_vk(vk_code: int) -> bool:
    if sys.platform != "win32":
        return False
    try:
        user32 = ctypes.windll.user32
        user32.keybd_event(vk_code, 0, 0, 0)
        time.sleep(0.02)
        user32.keybd_event(vk_code, 0, KEYEVENTF_KEYUP, 0)
        return True
    except Exception:
        return False


class SystemController:
    """Manages Windows audio, media playback, power states, and timed shutdowns."""

    def __init__(self) -> None:
        self._shutdown_target_ts: Optional[float] = None
        self._last_known_volume: Optional[int] = None
        self._last_known_muted: Optional[bool] = None

    def _with_audio_endpoint(self, callback):
        """Access Windows Core Audio IAudioEndpointVolume via pycaw safely in any thread."""
        if sys.platform != "win32":
            return None
        try:
            import comtypes
            from ctypes import POINTER, cast
            from comtypes import CLSCTX_ALL
            from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume

            comtypes.CoInitialize()
            try:
                devices = AudioUtilities.GetSpeakers()
                # Support both older pycaw (devices.Activate) and newer pycaw (devices.EndpointVolume)
                if hasattr(devices, "EndpointVolume"):
                    volume = devices.EndpointVolume
                else:
                    interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
                    volume = cast(interface, POINTER(IAudioEndpointVolume))
                return callback(volume)
            finally:
                comtypes.CoUninitialize()
        except Exception:
            return None

    def get_audio_state(self) -> tuple[Optional[int], Optional[bool]]:
        """Return (volume_percent 0..100, is_muted)."""
        def _read(vol):
            level = int(round(float(vol.GetMasterVolumeLevelScalar()) * 100.0))
            muted = bool(vol.GetMute())
            return max(0, min(100, level)), muted

        result = self._with_audio_endpoint(_read)
        if result is not None:
            self._last_known_volume, self._last_known_muted = result
            return result
        return self._last_known_volume, self._last_known_muted

    def set_volume(self, percent: int) -> tuple[bool, str, Optional[int]]:
        clamped = max(0, min(100, int(percent)))

        def _write(vol):
            vol.SetMasterVolumeLevelScalar(clamped / 100.0, None)
            if clamped > 0 and vol.GetMute():
                vol.SetMute(0, None)
            return clamped

        res = self._with_audio_endpoint(_write)
        if res is not None:
            self._last_known_volume = res
            self._last_known_muted = False if res > 0 else self._last_known_muted
            return True, f"Громкость: {res}%", res
        return False, "Не удалось установить точную громкость (проверьте pycaw)", self._last_known_volume

    def volume_step(self, delta: int) -> tuple[bool, str, Optional[int]]:
        current, _ = self.get_audio_state()
        if current is not None:
            return self.set_volume(current + delta)

        # Fallback to Win32 media volume keys
        vk = VK_VOLUME_UP if delta >= 0 else VK_VOLUME_DOWN
        steps = max(1, abs(delta) // 2)
        for _ in range(min(steps, 10)):
            _send_vk(vk)
        return True, "Громкость изменена", None

    def toggle_mute(self) -> tuple[bool, str, Optional[bool]]:
        def _toggle(vol):
            new_mute = 0 if bool(vol.GetMute()) else 1
            vol.SetMute(new_mute, None)
            return bool(new_mute)

        res = self._with_audio_endpoint(_toggle)
        if res is not None:
            self._last_known_muted = res
            return True, ("Звук выключен" if res else "Звук включён"), res

        if _send_vk(VK_VOLUME_MUTE):
            return True, "Переключён режим без звука", None
        return False, "Не удалось переключить звук", None

    def media_control(self, action: str) -> tuple[bool, str]:
        mapping = {
            "play_pause": (VK_MEDIA_PLAY_PAUSE, "Воспроизведение / Пауза"),
            "next": (VK_MEDIA_NEXT_TRACK, "Следующий трек"),
            "prev": (VK_MEDIA_PREV_TRACK, "Предыдущий трек"),
            "stop": (VK_MEDIA_STOP, "Стоп"),
        }
        entry = mapping.get(action)
        if not entry:
            return False, f"Неизвестная медиа-команда: {action}"
        vk, label = entry
        ok = _send_vk(vk)
        return ok, (label if ok else "Ошибка отправки медиа-клавиши")

    def lock_screen(self) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Блокировка доступна только на Windows"
        try:
            ok = bool(ctypes.windll.user32.LockWorkStation())
            return ok, ("Экран заблокирован" if ok else "Не удалось заблокировать экран")
        except Exception as exc:
            return False, f"Ошибка блокировки: {exc}"

    def sleep_pc(self) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Спящий режим доступен только на Windows"
        try:
            # SetSuspendState(bHibernate=False, bForce=True, bWakeupEventsDisabled=False)
            ok = bool(ctypes.windll.powrprof.SetSuspendState(False, True, False))
            return ok, ("Ноутбук переводится в спящий режим" if ok else "Не удалось перевести в сон")
        except Exception as exc:
            return False, f"Ошибка перехода в сон: {exc}"

    def schedule_shutdown(self, delay_seconds: int) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Выключение доступно только на Windows"
        seconds = max(10, min(86400, int(delay_seconds)))
        try:
            # Cancel any previous timer first so the new timer takes effect cleanly
            subprocess.run(["shutdown", "/a"], capture_output=True, creationflags=CREATE_NO_WINDOW)
            proc = subprocess.run(
                ["shutdown", "/s", "/t", str(seconds)],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
            )
            if proc.returncode == 0:
                self._shutdown_target_ts = time.time() + seconds
                mins = seconds // 60
                rem = seconds % 60
                human = f"{mins} мин" if rem == 0 and mins > 0 else f"{seconds} сек"
                return True, f"Выключение запланировано через {human}"
            return False, "Не удалось запланировать выключение"
        except Exception as exc:
            return False, f"Ошибка таймера выключения: {exc}"

    def cancel_shutdown(self) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Доступно только на Windows"
        try:
            proc = subprocess.run(
                ["shutdown", "/a"],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
            )
            self._shutdown_target_ts = None
            if proc.returncode == 0:
                return True, "Таймер выключения отменён"
            return True, "Активный таймер выключения отсутствует"
        except Exception as exc:
            return False, f"Ошибка отмены выключения: {exc}"

    def get_shutdown_remaining_sec(self) -> Optional[int]:
        if self._shutdown_target_ts is None:
            return None
        rem = int(self._shutdown_target_ts - time.time())
        if rem <= 0:
            self._shutdown_target_ts = None
            return None
        return rem

    def reboot_pc(self) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Перезагрузка доступна только на Windows"
        try:
            proc = subprocess.run(
                ["shutdown", "/r", "/t", "3"],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
            )
            if proc.returncode == 0:
                return True, "ПК перезагрузится через 3 секунды"
            return False, "Не удалось запустить перезагрузку"
        except Exception as exc:
            return False, f"Ошибка перезагрузки: {exc}"

    def turn_off_monitor(self) -> tuple[bool, str]:
        if sys.platform != "win32":
            return False, "Доступно только на Windows"
        try:
            # HWND_BROADCAST = 0xFFFF, WM_SYSCOMMAND = 0x0112, SC_MONITORPOWER = 0xF170, 2 = Power Off
            ctypes.windll.user32.SendMessageW(0xFFFF, 0x0112, 0xF170, 2)
            return True, "Экран ноутбука выключен"
        except Exception as exc:
            return False, f"Ошибка выключения экрана: {exc}"

    def get_brightness(self) -> Optional[int]:
        if sys.platform != "win32":
            return None
        try:
            import pythoncom
            import wmi

            pythoncom.CoInitialize()
            try:
                conn = wmi.WMI(namespace="wmi")
                items = conn.WmiMonitorBrightness()
                if items:
                    val = int(items[0].CurrentBrightness)
                    return max(0, min(100, val))
            finally:
                pythoncom.CoUninitialize()
        except Exception:
            pass
        return None

    def set_brightness(self, percent: int) -> tuple[bool, str, Optional[int]]:
        clamped = max(0, min(100, int(percent)))
        if sys.platform != "win32":
            return False, "Яркость доступна только на Windows", None
        try:
            import pythoncom
            import wmi

            pythoncom.CoInitialize()
            try:
                conn = wmi.WMI(namespace="wmi")
                methods = conn.WmiMonitorBrightnessMethods()
                if methods:
                    methods[0].WmiSetBrightness(clamped, 0)
                    return True, f"Яркость экрана: {clamped}%", clamped
                return False, "Управление яркостью не поддерживается этим монитором", None
            finally:
                pythoncom.CoUninitialize()
        except Exception as exc:
            return False, f"Ошибка регулировки яркости: {exc}", None

    def get_supported_refresh_rates(self) -> list[int]:
        if sys.platform != "win32":
            return []
        try:
            from telemetry import _DEVMODEW, ENUM_CURRENT_SETTINGS

            cur = _DEVMODEW()
            cur.dmSize = ctypes.sizeof(_DEVMODEW)
            if not ctypes.windll.user32.EnumDisplaySettingsW(None, ENUM_CURRENT_SETTINGS, ctypes.byref(cur)):
                return []
            cur_w, cur_h = int(cur.dmPelsWidth), int(cur.dmPelsHeight)
            rates: set[int] = {int(cur.dmDisplayFrequency)}
            idx = 0
            while idx < 512:
                dm = _DEVMODEW()
                dm.dmSize = ctypes.sizeof(_DEVMODEW)
                if not ctypes.windll.user32.EnumDisplaySettingsW(None, idx, ctypes.byref(dm)):
                    break
                if int(dm.dmPelsWidth) == cur_w and int(dm.dmPelsHeight) == cur_h:
                    hz = int(dm.dmDisplayFrequency)
                    if 30 <= hz <= 500:
                        rates.add(hz)
                idx += 1
            return sorted(rates)
        except Exception:
            return []

    def set_refresh_rate(self, target_hz: int) -> tuple[bool, str, Optional[int]]:
        if sys.platform != "win32":
            return False, "Смена герцовки доступна только на Windows", None
        try:
            from telemetry import _DEVMODEW, ENUM_CURRENT_SETTINGS

            dm = _DEVMODEW()
            dm.dmSize = ctypes.sizeof(_DEVMODEW)
            if not ctypes.windll.user32.EnumDisplaySettingsW(None, ENUM_CURRENT_SETTINGS, ctypes.byref(dm)):
                return False, "Не удалось прочитать настройки дисплея", None
            dm.dmDisplayFrequency = int(target_hz)
            dm.dmFields = 0x00400000  # DM_DISPLAYFREQUENCY
            res = ctypes.windll.user32.ChangeDisplaySettingsW(ctypes.byref(dm), 0)
            if res == 0:  # DISP_CHANGE_SUCCESSFUL
                return True, f"Частота экрана: {target_hz} Гц", int(target_hz)
            return False, f"Режим {target_hz} Гц не поддерживается (код {res})", None
        except Exception as exc:
            return False, f"Ошибка смены частоты: {exc}", None
