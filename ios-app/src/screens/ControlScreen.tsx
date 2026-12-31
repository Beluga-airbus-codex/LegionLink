import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { StatusBadge } from '../components/StatusBadge';
import { useLegion } from '../context/LegionContext';
import { COLORS, MODE_META, PowerMode } from '../theme';
import { BatteryChargeMode } from '../types';

interface ControlScreenProps {
  onOpenConnect: () => void;
}

const DEFAULT_MODES: PowerMode[] = ['quiet', 'balanced', 'performance', 'extreme', 'custom'];

const BATTERY_MODES: Array<{ key: BatteryChargeMode; label: string; sub: string }> = [
  { key: 'conservation', label: 'Консервация', sub: '80%' },
  { key: 'normal', label: 'Обычный', sub: '100%' },
  { key: 'rapidcharge', label: 'Быстрая', sub: 'Rapid' },
];

const HYBRID_MODES: Array<{ key: string; label: string }> = [
  { key: 'on', label: 'Гибрид' },
  { key: 'onauto', label: 'Авто' },
  { key: 'onigpuonly', label: 'iGPU' },
  { key: 'off', label: 'dGPU' },
];

const ALWAYS_ON_USB_MODES: Array<{ key: string; label: string }> = [
  { key: 'off', label: 'Выкл' },
  { key: 'onwhensleeping', label: 'Во сне' },
  { key: 'onalways', label: 'Всегда' },
];

const INSTANT_BOOT_MODES: Array<{ key: string; label: string }> = [
  { key: 'off', label: 'Выкл' },
  { key: 'acadapter', label: 'AC' },
  { key: 'usbpowerdelivery', label: 'USB-C' },
  { key: 'acadapterandusbpowerdelivery', label: 'Оба' },
];

const SPECTRUM_PROFILES = [1, 2, 3, 4, 5, 6];

const SHUTDOWN_PRESETS = [
  { label: '15м', seconds: 15 * 60 },
  { label: '30м', seconds: 30 * 60 },
  { label: '60м', seconds: 60 * 60 },
  { label: '2ч', seconds: 120 * 60 },
];

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const ControlScreen: React.FC<ControlScreenProps> = ({ onOpenConnect }) => {
  const { status, latencyMs, telemetry, sendCommand, sendCommandAsync, showToast } = useLegion();

  const serverVolume = telemetry?.audio.volume ?? 50;
  const isMuted = Boolean(telemetry?.audio.muted);
  const serverBrightness = telemetry?.display.brightness ?? 70;
  const currentHz = telemetry?.display.refresh_rate_hz ?? null;
  const availableHz = telemetry?.display.available_hz ?? [];
  const activeMode = (telemetry?.power.power_mode || 'balanced') as PowerMode;
  const availableModes: PowerMode[] =
    telemetry?.power.available_modes && telemetry.power.available_modes.length > 0
      ? (telemetry.power.available_modes.filter((m): m is PowerMode => m in MODE_META))
      : DEFAULT_MODES;
  const batteryMode = (telemetry?.power.battery_mode || (telemetry?.power.conservation_mode ? 'conservation' : 'normal')) as BatteryChargeMode;
  const lltAvailable = Boolean(telemetry?.power.llt_available);
  const legion = telemetry?.legion;
  const helpers = telemetry?.helpers;
  const shutdownRem = telemetry?.system.shutdown_remaining_sec ?? null;

  const [localVol, setLocalVol] = useState<number>(serverVolume);
  const [draggingVol, setDraggingVol] = useState(false);

  const [localBright, setLocalBright] = useState<number>(serverBrightness);
  const [draggingBright, setDraggingBright] = useState(false);

  const [localKbdBright, setLocalKbdBright] = useState<number>(legion?.spectrum_brightness ?? 5);
  const [draggingKbdBright, setDraggingKbdBright] = useState(false);
  const [launchingHelpers, setLaunchingHelpers] = useState(false);

  useEffect(() => {
    if (!draggingVol && telemetry?.audio.volume != null) {
      setLocalVol(telemetry.audio.volume);
    }
  }, [draggingVol, telemetry?.audio.volume]);

  useEffect(() => {
    if (!draggingBright && telemetry?.display.brightness != null) {
      setLocalBright(telemetry.display.brightness);
    }
  }, [draggingBright, telemetry?.display.brightness]);

  useEffect(() => {
    if (!draggingKbdBright && legion?.spectrum_brightness != null) {
      setLocalKbdBright(legion.spectrum_brightness);
    }
  }, [draggingKbdBright, legion?.spectrum_brightness]);

  const handleSelectMode = (mode: PowerMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendCommand('set_power_mode', { mode });
  };

  const handleBatteryMode = (mode: BatteryChargeMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sendCommand('set_battery_mode', { mode });
  };

  const handleLegionFeature = (feature: string, value: string | boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sendCommand('set_legion_feature', { feature, value });
  };

  const handleLaunchSensors = async (installLhm: boolean) => {
    if (launchingHelpers) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setLaunchingHelpers(true);
    const res = await sendCommandAsync('launch_sensor_apps', { install_lhm: installLhm }, 50000);
    setLaunchingHelpers(false);
    showToast(res.message || (res.ok ? 'Приложения запущены' : 'Ошибка запуска'), res.ok);
  };

  const handleSleep = () => {
    Alert.alert('Перевести ПК в сон?', 'Соединение будет приостановлено до пробуждения.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'В сон',
        style: 'destructive',
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          sendCommand('system_sleep');
        },
      },
    ]);
  };

  const handleReboot = () => {
    Alert.alert('Перезагрузить ПК?', 'Компьютер перезагрузится через 3 секунды.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Перезагрузить',
        style: 'destructive',
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          sendCommand('system_reboot');
        },
      },
    ]);
  };

  const handleScheduleShutdown = (label: string, seconds: number) => {
    Alert.alert(`Выключение через ${label}?`, 'Таймер можно отменить в любой момент.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Запланировать',
        style: 'destructive',
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          sendCommand('system_shutdown', { delay_seconds: seconds });
        },
      },
    ]);
  };

  const hasFeature = (key: string) =>
    !legion?.supported_features || legion.supported_features.length === 0 || legion.supported_features.includes(key);

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
      {/* Compact Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Пульт управления</Text>
        <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
      </View>

      {/* Thermal / Power Modes (Quiet, Balanced, Performance, Extreme, Custom) */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Режим питания Legion</Text>
          <Text style={styles.tag}>{lltAvailable ? 'LLT CLI' : 'Windows'}</Text>
        </View>

        <View style={styles.modesWrap}>
          {availableModes.map((modeKey) => {
            const meta = MODE_META[modeKey];
            const isActive = activeMode === modeKey;
            return (
              <Pressable
                key={modeKey}
                onPress={() => handleSelectMode(modeKey)}
                style={({ pressed }) => [
                  styles.modeTile,
                  isActive && styles.modeTileActive,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.modeLed,
                    { backgroundColor: isActive ? meta.color : COLORS.borderLight },
                  ]}
                />
                <Text style={[styles.modeName, isActive && styles.modeNameActive]}>
                  {meta.subtitle}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Battery Charging Mode (Conservation / Normal / Rapid) + Night Charge */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Режим зарядки батареи</Text>
          <Text style={styles.tag}>
            {telemetry?.battery.percent != null ? `${telemetry.battery.percent}%` : '—'}
          </Text>
        </View>

        <View style={styles.chipRow}>
          {BATTERY_MODES.map((bm) => {
            const active = batteryMode === bm.key;
            return (
              <Pressable
                key={bm.key}
                onPress={() => handleBatteryMode(bm.key)}
                style={({ pressed }) => [
                  styles.chipBtn,
                  active && styles.chipBtnActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{bm.label}</Text>
                <Text style={[styles.chipSub, active && styles.chipSubActive]}>{bm.sub}</Text>
              </Pressable>
            );
          })}
        </View>

        {hasFeature('battery-night-charge') && (
          <>
            <View style={styles.divider} />
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inlineLabel}>Ночная зарядка аккумулятора</Text>
                <Text style={styles.inlineSub}>До 80% ночью, 100% к утру</Text>
              </View>
              <Switch
                value={Boolean(legion?.battery_night_charge)}
                onValueChange={(v) => handleLegionFeature('battery-night-charge', v)}
                trackColor={{ false: COLORS.surfacePressed, true: 'rgba(48, 164, 108, 0.45)' }}
                thumbColor={legion?.battery_night_charge ? COLORS.green : COLORS.textSecondary}
              />
            </View>
          </>
        )}
      </View>

      {/* Keyboard Backlight (Spectrum RGB: Brightness 0-9 + Profiles 1-6) */}
      {lltAvailable && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Подсветка клавиатуры</Text>
            <Text style={styles.readout}>
              {Math.round(localKbdBright)}/9
              {legion?.spectrum_profile != null ? ` · П${legion.spectrum_profile}` : ''}
            </Text>
          </View>

          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={9}
            step={1}
            value={localKbdBright}
            minimumTrackTintColor={COLORS.cyan}
            maximumTrackTintColor={COLORS.surfacePressed}
            thumbTintColor={COLORS.white}
            onSlidingStart={() => setDraggingKbdBright(true)}
            onValueChange={(v) => setLocalKbdBright(Math.round(v))}
            onSlidingComplete={(v) => {
              const lvl = Math.round(v);
              setLocalKbdBright(lvl);
              setDraggingKbdBright(false);
              sendCommand('set_spectrum_brightness', { level: lvl }, true);
            }}
          />

          <View style={styles.chipRow}>
            {SPECTRUM_PROFILES.map((p) => {
              const active = legion?.spectrum_profile === p;
              return (
                <Pressable
                  key={p}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    sendCommand('set_spectrum_profile', { profile: p });
                  }}
                  style={[styles.profileChip, active && styles.profileChipActive]}
                >
                  <Text style={[styles.profileChipText, active && styles.profileChipTextActive]}>
                    {p}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Display, HDR, OverDrive & GPU Hybrid Mode */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Дисплей и видеокарта</Text>
          <Text style={styles.readout}>
            {telemetry?.display.brightness != null ? `${Math.round(localBright)}%` : '—'}
          </Text>
        </View>

        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={100}
          step={5}
          value={localBright}
          minimumTrackTintColor={COLORS.textPrimary}
          maximumTrackTintColor={COLORS.surfacePressed}
          thumbTintColor={COLORS.white}
          onSlidingStart={() => setDraggingBright(true)}
          onValueChange={(v) => setLocalBright(Math.round(v))}
          onSlidingComplete={(v) => {
            const rounded = Math.round(v);
            setLocalBright(rounded);
            setDraggingBright(false);
            sendCommand('brightness_set', { level: rounded }, true);
          }}
        />

        {availableHz.length > 0 && (
          <View style={styles.hzRow}>
            {availableHz.map((hz) => {
              const active = currentHz === hz;
              return (
                <Pressable
                  key={hz}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    sendCommand('set_refresh_rate', { hz });
                  }}
                  style={[styles.hzChip, active && styles.hzChipActive]}
                >
                  <Text style={[styles.hzChipText, active && styles.hzChipTextActive]}>
                    {hz} Гц
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        {lltAvailable && (
          <>
            <View style={styles.divider} />
            <View style={styles.toggleGrid}>
              {hasFeature('hdr') && (
                <Pressable
                  onPress={() => handleLegionFeature('hdr', !legion?.hdr)}
                  style={[styles.toggleTile, legion?.hdr && styles.toggleTileActive]}
                >
                  <Text style={[styles.toggleTileText, legion?.hdr && styles.toggleTileTextActive]}>
                    HDR
                  </Text>
                  <Text style={styles.toggleTileState}>{legion?.hdr ? 'ВКЛ' : 'ВЫКЛ'}</Text>
                </Pressable>
              )}
              {hasFeature('over-drive') && (
                <Pressable
                  onPress={() => handleLegionFeature('over-drive', !legion?.over_drive)}
                  style={[styles.toggleTile, legion?.over_drive && styles.toggleTileActive]}
                >
                  <Text
                    style={[styles.toggleTileText, legion?.over_drive && styles.toggleTileTextActive]}
                  >
                    Over Drive
                  </Text>
                  <Text style={styles.toggleTileState}>{legion?.over_drive ? 'ВКЛ' : 'ВЫКЛ'}</Text>
                </Pressable>
              )}
            </View>

            {hasFeature('hybrid-mode') && (
              <>
                <View style={styles.rowBetween}>
                  <Text style={styles.inlineSub}>Режим видеокарты (может требовать ребут)</Text>
                  {telemetry?.gpu.pstate && (
                    <Text style={styles.tag}>dGPU {telemetry.gpu.pstate}</Text>
                  )}
                </View>
                <View style={styles.chipRow}>
                  {HYBRID_MODES.map((hm) => {
                    const active = legion?.hybrid_mode === hm.key;
                    return (
                      <Pressable
                        key={hm.key}
                        onPress={() => handleLegionFeature('hybrid-mode', hm.key)}
                        style={[styles.hzChip, active && styles.hzChipActive]}
                      >
                        <Text style={[styles.hzChipText, active && styles.hzChipTextActive]}>
                          {hm.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </>
        )}
      </View>

      {/* Input & Hardware Locks (Mic, Touchpad, Fn, Win Key) */}
      {lltAvailable && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Ввод и блокировки</Text>

          <View style={styles.toggleGrid}>
            {hasFeature('microphone') && (
              <Pressable
                onPress={() => handleLegionFeature('microphone', !legion?.microphone)}
                style={[styles.toggleTile, legion?.microphone && styles.toggleTileActive]}
              >
                <Ionicons
                  name={legion?.microphone ? 'mic-outline' : 'mic-off-outline'}
                  size={15}
                  color={legion?.microphone ? COLORS.green : COLORS.red}
                />
                <Text style={styles.toggleTileText}>Микрофон</Text>
                <Text style={styles.toggleTileState}>{legion?.microphone ? 'ВКЛ' : 'ВЫКЛ'}</Text>
              </Pressable>
            )}
            {hasFeature('touchpad-lock') && (
              <Pressable
                onPress={() => handleLegionFeature('touchpad-lock', !legion?.touchpad_lock)}
                style={[styles.toggleTile, legion?.touchpad_lock && styles.toggleTileActive]}
              >
                <Ionicons
                  name="tablet-landscape-outline"
                  size={15}
                  color={legion?.touchpad_lock ? COLORS.cyan : COLORS.textSecondary}
                />
                <Text style={styles.toggleTileText}>Тачпад</Text>
                <Text style={styles.toggleTileState}>
                  {legion?.touchpad_lock ? 'БЛОК' : 'АКТИВ'}
                </Text>
              </Pressable>
            )}
            {hasFeature('fn-lock') && (
              <Pressable
                onPress={() => handleLegionFeature('fn-lock', !legion?.fn_lock)}
                style={[styles.toggleTile, legion?.fn_lock && styles.toggleTileActive]}
              >
                <Text style={styles.toggleTileText}>Fn Lock</Text>
                <Text style={styles.toggleTileState}>{legion?.fn_lock ? 'ВКЛ' : 'ВЫКЛ'}</Text>
              </Pressable>
            )}
            {hasFeature('win-key') && (
              <Pressable
                onPress={() => handleLegionFeature('win-key', !legion?.win_key_lock)}
                style={[styles.toggleTile, legion?.win_key_lock && styles.toggleTileActive]}
              >
                <Text style={styles.toggleTileText}>Блок Win</Text>
                <Text style={styles.toggleTileState}>
                  {legion?.win_key_lock ? 'ВКЛ' : 'ВЫКЛ'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      )}

      {/* Laptop Power Settings (Always-On USB, Instant Boot, Flip to Start, Sensor Helpers) */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Оборудование и датчики</Text>

        {lltAvailable && hasFeature('always-on-usb') && (
          <View style={{ gap: 5 }}>
            <Text style={styles.inlineSub}>Постоянное питание от USB</Text>
            <View style={styles.chipRow}>
              {ALWAYS_ON_USB_MODES.map((u) => {
                const active = legion?.always_on_usb === u.key;
                return (
                  <Pressable
                    key={u.key}
                    onPress={() => handleLegionFeature('always-on-usb', u.key)}
                    style={[styles.hzChip, active && styles.hzChipActive]}
                  >
                    <Text style={[styles.hzChipText, active && styles.hzChipTextActive]}>
                      {u.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {lltAvailable && hasFeature('instant-boot') && (
          <View style={{ gap: 5 }}>
            <Text style={styles.inlineSub}>Мгновенное включение (от зарядки)</Text>
            <View style={styles.chipRow}>
              {INSTANT_BOOT_MODES.map((ib) => {
                const active = legion?.instant_boot === ib.key;
                return (
                  <Pressable
                    key={ib.key}
                    onPress={() => handleLegionFeature('instant-boot', ib.key)}
                    style={[styles.hzChip, active && styles.hzChipActive]}
                  >
                    <Text style={[styles.hzChipText, active && styles.hzChipTextActive]}>
                      {ib.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {lltAvailable && hasFeature('flip-to-start') && (
          <View style={styles.rowBetween}>
            <Text style={styles.inlineLabel}>Включение при открытии крышки</Text>
            <Switch
              value={Boolean(legion?.flip_to_start)}
              onValueChange={(v) => handleLegionFeature('flip-to-start', v)}
              trackColor={{ false: COLORS.surfacePressed, true: 'rgba(48, 164, 108, 0.45)' }}
              thumbColor={legion?.flip_to_start ? COLORS.green : COLORS.textSecondary}
            />
          </View>
        )}

        <View style={styles.divider} />

        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.inlineLabel}>Службы LLT и датчики температур</Text>
            <Text style={styles.inlineSub}>
              LLT: {helpers?.llt_running ? 'работает' : 'остановлен'} · Датчик CPU:{' '}
              {helpers?.sensor_app_running
                ? helpers.sensor_app_name || 'активен'
                : helpers?.sensor_app_installed
                ? 'остановлен'
                : 'не установлен'}
            </Text>
          </View>
          <Pressable
            onPress={() => handleLaunchSensors(!helpers?.sensor_app_installed)}
            disabled={launchingHelpers}
            style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
          >
            {launchingHelpers ? (
              <ActivityIndicator size="small" color={COLORS.textPrimary} />
            ) : (
              <Text style={styles.actionPillText}>
                {helpers?.sensor_app_installed ? 'Запустить' : 'Установить'}
              </Text>
            )}
          </Pressable>
        </View>
      </View>

      {/* Audio & Media combined */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Звук и медиа</Text>
          <Text style={[styles.readout, isMuted && { color: COLORS.red }]}>
            {isMuted ? 'Без звука' : `${Math.round(localVol)}%`}
          </Text>
        </View>

        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={100}
          step={1}
          value={localVol}
          minimumTrackTintColor={isMuted ? COLORS.red : COLORS.textPrimary}
          maximumTrackTintColor={COLORS.surfacePressed}
          thumbTintColor={COLORS.white}
          onSlidingStart={() => setDraggingVol(true)}
          onValueChange={(v) => setLocalVol(Math.round(v))}
          onSlidingComplete={(v) => {
            const rounded = Math.round(v);
            setLocalVol(rounded);
            setDraggingVol(false);
            sendCommand('volume_set', { level: rounded }, true);
          }}
        />

        <View style={styles.btnRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              sendCommand('volume_down', { step: 5 }, true);
            }}
            style={({ pressed }) => [styles.compactBtn, pressed && styles.pressed]}
          >
            <Text style={styles.compactBtnText}>-5%</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              sendCommand('volume_mute');
            }}
            style={({ pressed }) => [
              styles.compactBtn,
              isMuted && styles.dangerBtn,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={isMuted ? 'volume-mute' : 'volume-off-outline'}
              size={15}
              color={isMuted ? COLORS.red : COLORS.textPrimary}
            />
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              sendCommand('volume_up', { step: 5 }, true);
            }}
            style={({ pressed }) => [styles.compactBtn, pressed && styles.pressed]}
          >
            <Text style={styles.compactBtnText}>+5%</Text>
          </Pressable>

          <View style={styles.btnSep} />

          <Pressable
            onPress={() => sendCommand('media_prev')}
            style={({ pressed }) => [styles.compactBtn, pressed && styles.pressed]}
          >
            <Ionicons name="play-skip-back" size={15} color={COLORS.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => sendCommand('media_play_pause')}
            style={({ pressed }) => [styles.compactBtnPrimary, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="play" size={15} color={COLORS.bg} />
          </Pressable>
          <Pressable
            onPress={() => sendCommand('media_next')}
            style={({ pressed }) => [styles.compactBtn, pressed && styles.pressed]}
          >
            <Ionicons name="play-skip-forward" size={15} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Power Actions & Shutdown Timer */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Питание ПК</Text>

        <View style={styles.btnRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              sendCommand('system_lock');
            }}
            style={({ pressed }) => [styles.powerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="lock-closed-outline" size={16} color={COLORS.textPrimary} />
            <Text style={styles.powerBtnLabel}>Блок</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              sendCommand('monitor_off');
            }}
            style={({ pressed }) => [styles.powerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="eye-off-outline" size={16} color={COLORS.textPrimary} />
            <Text style={styles.powerBtnLabel}>Экран</Text>
          </Pressable>

          <Pressable
            onPress={handleSleep}
            style={({ pressed }) => [styles.powerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="moon-outline" size={16} color={COLORS.textPrimary} />
            <Text style={styles.powerBtnLabel}>Сон</Text>
          </Pressable>

          <Pressable
            onPress={handleReboot}
            style={({ pressed }) => [styles.powerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={16} color={COLORS.amber} />
            <Text style={styles.powerBtnLabel}>Ребут</Text>
          </Pressable>
        </View>

        {shutdownRem != null && shutdownRem > 0 ? (
          <View style={styles.countdownBox}>
            <Text style={styles.countdownText}>
              Выключение через {formatCountdown(shutdownRem)}
            </Text>
            <Pressable
              onPress={() => sendCommand('system_shutdown_cancel')}
              style={styles.cancelTimerBtn}
            >
              <Text style={styles.cancelTimerText}>Отменить</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.timerRow}>
            <Text style={styles.timerLabel}>Таймер:</Text>
            {SHUTDOWN_PRESETS.map((preset) => (
              <Pressable
                key={preset.seconds}
                onPress={() => handleScheduleShutdown(preset.label, preset.seconds)}
                style={({ pressed }) => [styles.timerChip, pressed && styles.pressed]}
              >
                <Text style={styles.timerChipText}>{preset.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: COLORS.bg },
  content: {
    padding: 12,
    paddingBottom: 28,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 9,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  tag: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  readout: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  modesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  modeTile: {
    flexGrow: 1,
    minWidth: '30%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingVertical: 9,
    paddingHorizontal: 8,
  },
  modeTileActive: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.borderLight,
  },
  modeLed: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  modeName: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  modeNameActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chipBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingVertical: 8,
    gap: 1,
  },
  chipBtnActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  chipText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  chipTextActive: {
    color: COLORS.bg,
  },
  chipSub: {
    color: COLORS.textMuted,
    fontSize: 9.5,
    fontWeight: '500',
  },
  chipSubActive: {
    color: COLORS.surface,
  },
  profileChip: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 6,
  },
  profileChipActive: {
    backgroundColor: COLORS.cyan,
    borderColor: COLORS.cyan,
  },
  profileChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  profileChipTextActive: {
    color: COLORS.bg,
  },
  toggleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  toggleTile: {
    flexGrow: 1,
    minWidth: '46%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  toggleTileActive: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.borderLight,
  },
  toggleTileText: {
    flex: 1,
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  toggleTileTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  toggleTileState: {
    color: COLORS.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  actionPill: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 84,
    alignItems: 'center',
  },
  actionPillText: {
    color: COLORS.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
  inlineLabel: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '500',
  },
  inlineSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
  slider: {
    width: '100%',
    height: 30,
  },
  hzRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  hzChip: {
    flex: 1,
    minWidth: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 6,
    paddingVertical: 7,
  },
  hzChipActive: {
    backgroundColor: COLORS.textPrimary,
    borderColor: COLORS.textPrimary,
  },
  hzChipText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hzChipTextActive: {
    color: COLORS.bg,
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  compactBtn: {
    flex: 1,
    height: 36,
    borderRadius: 7,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactBtnPrimary: {
    flex: 1.15,
    height: 36,
    borderRadius: 7,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactBtnText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  dangerBtn: {
    backgroundColor: COLORS.redSoft,
    borderColor: 'rgba(229, 72, 77, 0.35)',
  },
  btnSep: {
    width: 1,
    height: 20,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: 1,
  },
  powerBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingVertical: 10,
  },
  powerBtnLabel: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '500',
  },
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timerLabel: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    fontWeight: '500',
  },
  timerChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 6,
    paddingVertical: 7,
  },
  timerChipText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  countdownBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: 'rgba(229, 72, 77, 0.4)',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  countdownText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cancelTimerBtn: {
    backgroundColor: COLORS.red,
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  cancelTimerText: {
    color: COLORS.white,
    fontSize: 11.5,
    fontWeight: '600',
  },
  pressed: {
    backgroundColor: COLORS.surfacePressed,
  },
});
