import React, { useEffect, useState } from 'react';
import {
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

interface ControlScreenProps {
  onOpenConnect: () => void;
}

const MODES: PowerMode[] = ['quiet', 'balanced', 'performance'];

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
  const { status, latencyMs, telemetry, sendCommand } = useLegion();

  const serverVolume = telemetry?.audio.volume ?? 50;
  const isMuted = Boolean(telemetry?.audio.muted);
  const serverBrightness = telemetry?.display.brightness ?? 70;
  const currentHz = telemetry?.display.refresh_rate_hz ?? null;
  const availableHz = telemetry?.display.available_hz ?? [];
  const activeMode = (telemetry?.power.power_mode || 'balanced') as PowerMode;
  const conservationOn = Boolean(telemetry?.power.conservation_mode);
  const lltAvailable = Boolean(telemetry?.power.llt_available);
  const shutdownRem = telemetry?.system.shutdown_remaining_sec ?? null;

  const [localVol, setLocalVol] = useState<number>(serverVolume);
  const [draggingVol, setDraggingVol] = useState(false);

  const [localBright, setLocalBright] = useState<number>(serverBrightness);
  const [draggingBright, setDraggingBright] = useState(false);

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

  const handleSelectMode = (mode: PowerMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendCommand('set_power_mode', { mode });
  };

  const handleConservationToggle = (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sendCommand('set_conservation_mode', { enabled: value });
  };

  const handleSleep = () => {
    Alert.alert(
      'Перевести ПК в сон?',
      'Соединение будет приостановлено до пробуждения.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'В сон',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            sendCommand('system_sleep');
          },
        },
      ]
    );
  };

  const handleReboot = () => {
    Alert.alert(
      'Перезагрузить ПК?',
      'Компьютер перезагрузится через 3 секунды.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Перезагрузить',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            sendCommand('system_reboot');
          },
        },
      ]
    );
  };

  const handleScheduleShutdown = (label: string, seconds: number) => {
    Alert.alert(
      `Выключение через ${label}?`,
      'Таймер можно отменить в любой момент.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Запланировать',
          style: 'destructive',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            sendCommand('system_shutdown', { delay_seconds: seconds });
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
      {/* Compact Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Пульт управления</Text>
        <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
      </View>

      {/* Thermal Modes + Battery Limit */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Охлаждение Legion</Text>
          <Text style={styles.tag}>{lltAvailable ? 'LLT CLI' : 'Windows'}</Text>
        </View>

        <View style={styles.modesGrid}>
          {MODES.map((modeKey) => {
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

        <View style={styles.divider} />

        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.inlineLabel}>Лимит заряда АКБ 80%</Text>
            <Text style={styles.inlineSub}>Conservation Mode при работе от сети</Text>
          </View>
          <Switch
            value={conservationOn}
            onValueChange={handleConservationToggle}
            trackColor={{ false: COLORS.surfacePressed, true: 'rgba(48, 164, 108, 0.45)' }}
            thumbColor={conservationOn ? COLORS.green : COLORS.textSecondary}
          />
        </View>
      </View>

      {/* Display: Brightness + Refresh Rate */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Дисплей и яркость</Text>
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
    paddingBottom: 24,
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
  modesGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  modeTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 7,
    paddingVertical: 9,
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
    minWidth: 64,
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
