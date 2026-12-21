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
  { label: '15 мин', seconds: 15 * 60 },
  { label: '30 мин', seconds: 30 * 60 },
  { label: '60 мин', seconds: 60 * 60 },
  { label: '2 часа', seconds: 120 * 60 },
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
  const activeMode = (telemetry?.power.power_mode || 'balanced') as PowerMode;
  const conservationOn = Boolean(telemetry?.power.conservation_mode);
  const lltAvailable = Boolean(telemetry?.power.llt_available);
  const shutdownRem = telemetry?.system.shutdown_remaining_sec ?? null;

  const [localVol, setLocalVol] = useState<number>(serverVolume);
  const [draggingVol, setDraggingVol] = useState(false);

  useEffect(() => {
    if (!draggingVol && telemetry?.audio.volume != null) {
      setLocalVol(telemetry.audio.volume);
    }
  }, [draggingVol, telemetry?.audio.volume]);

  const handleSelectMode = (mode: PowerMode) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendCommand('set_power_mode', { mode });
  };

  const handleConservationToggle = (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    sendCommand('set_conservation_mode', { enabled: value });
  };

  const handleLock = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendCommand('system_lock');
  };

  const handleSleep = () => {
    Alert.alert(
      'Перевести ноутбук в сон?',
      'Соединение LegionLink будет приостановлено до пробуждения ПК.',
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

  const handleScheduleShutdown = (label: string, seconds: number) => {
    Alert.alert(
      `Выключение через ${label}?`,
      'Вы сможете отменить таймер в любой момент до выключения.',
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
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Управление</Text>
          <Text style={styles.subtitle}>Охлаждение, звук и питание ПК</Text>
        </View>
        <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
      </View>

      {/* Thermal / Performance Modes */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Режим производительности</Text>
          <Text style={styles.backendTag}>
            {lltAvailable ? 'LLT CLI' : 'Windows'}
          </Text>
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
                <Text
                  style={[styles.modeName, isActive && styles.modeNameActive]}
                  numberOfLines={1}
                >
                  {meta.label}
                </Text>
                <Text style={styles.modeSub}>{meta.subtitle}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Battery Conservation Mode (80%) */}
      <View style={styles.card}>
        <View style={styles.conservationRow}>
          <View style={styles.conservationTextWrap}>
            <Text style={styles.cardTitle}>Лимит заряда 80%</Text>
            <Text style={styles.cardDesc}>
              {lltAvailable
                ? 'Conservation Mode снижает износ батареи при работе от сети'
                : 'Требуется Lenovo Legion Toolkit с включённым CLI'}
            </Text>
          </View>
          <Switch
            value={conservationOn}
            onValueChange={handleConservationToggle}
            trackColor={{ false: COLORS.surfacePressed, true: 'rgba(48, 164, 108, 0.45)' }}
            thumbColor={conservationOn ? COLORS.green : COLORS.textSecondary}
          />
        </View>
      </View>

      {/* Volume Control */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Громкость</Text>
          <Text style={[styles.volReadout, isMuted && { color: COLORS.red }]}>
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

        <View style={styles.volBtnRow}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              sendCommand('volume_down', { step: 5 }, true);
            }}
            style={({ pressed }) => [styles.smallActionBtn, pressed && styles.pressed]}
          >
            <Ionicons name="remove" size={18} color={COLORS.textPrimary} />
            <Text style={styles.smallActionText}>5%</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              sendCommand('volume_mute');
            }}
            style={({ pressed }) => [
              styles.smallActionBtn,
              isMuted && styles.muteBtnActive,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={isMuted ? 'volume-mute' : 'volume-off-outline'}
              size={16}
              color={isMuted ? COLORS.red : COLORS.textPrimary}
            />
            <Text style={[styles.smallActionText, isMuted && { color: COLORS.red }]}>
              {isMuted ? 'Вкл.' : 'Мут'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              sendCommand('volume_up', { step: 5 }, true);
            }}
            style={({ pressed }) => [styles.smallActionBtn, pressed && styles.pressed]}
          >
            <Ionicons name="add" size={18} color={COLORS.textPrimary} />
            <Text style={styles.smallActionText}>5%</Text>
          </Pressable>
        </View>
      </View>

      {/* Media Player */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Медиа</Text>
        <View style={styles.mediaRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              sendCommand('media_prev');
            }}
            style={({ pressed }) => [styles.mediaBtn, pressed && styles.pressed]}
          >
            <Ionicons name="play-skip-back" size={19} color={COLORS.textPrimary} />
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              sendCommand('media_play_pause');
            }}
            style={({ pressed }) => [styles.mediaPlayBtn, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="play" size={18} color={COLORS.bg} />
            <Text style={styles.mediaPlayDivider}>/</Text>
            <Ionicons name="pause" size={18} color={COLORS.bg} />
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              sendCommand('media_next');
            }}
            style={({ pressed }) => [styles.mediaBtn, pressed && styles.pressed]}
          >
            <Ionicons name="play-skip-forward" size={19} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      </View>

      {/* PC Power Controls */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Питание ПК</Text>

        <View style={styles.powerRow}>
          <Pressable
            onPress={handleLock}
            style={({ pressed }) => [styles.powerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="lock-closed-outline" size={18} color={COLORS.textPrimary} />
            <Text style={styles.powerBtnLabel}>Блокировка</Text>
          </Pressable>

          <Pressable
            onPress={handleSleep}
            style={({ pressed }) => [styles.powerBtn, pressed && styles.pressed]}
          >
            <Ionicons name="moon-outline" size={18} color={COLORS.textPrimary} />
            <Text style={styles.powerBtnLabel}>Сон</Text>
          </Pressable>
        </View>

        <Text style={styles.timerHeading}>Таймер выключения</Text>

        {shutdownRem != null && shutdownRem > 0 ? (
          <View style={styles.countdownBox}>
            <View style={styles.countdownLeft}>
              <Ionicons name="timer-outline" size={18} color={COLORS.red} />
              <Text style={styles.countdownText}>
                Через {formatCountdown(shutdownRem)}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                sendCommand('system_shutdown_cancel');
              }}
              style={styles.cancelTimerBtn}
            >
              <Text style={styles.cancelTimerText}>Отменить</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.timerGrid}>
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
    padding: 16,
    paddingBottom: 96,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 4,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 11,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  cardDesc: {
    color: COLORS.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  backendTag: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  modesGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  modeTile: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 5,
  },
  modeTileActive: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.borderLight,
  },
  modeLed: {
    width: 18,
    height: 3,
    borderRadius: 2,
    marginBottom: 2,
  },
  modeName: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  modeNameActive: {
    color: COLORS.textPrimary,
  },
  modeSub: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '400',
  },
  conservationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  conservationTextWrap: {
    flex: 1,
  },
  volReadout: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  slider: {
    width: '100%',
    height: 34,
  },
  volBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  smallActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 10,
  },
  muteBtnActive: {
    backgroundColor: COLORS.redSoft,
    borderColor: 'rgba(229, 72, 77, 0.35)',
  },
  smallActionText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mediaBtn: {
    flex: 1,
    height: 46,
    borderRadius: 8,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaPlayBtn: {
    flex: 1.4,
    height: 46,
    borderRadius: 8,
    backgroundColor: COLORS.textPrimary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  mediaPlayDivider: {
    color: COLORS.bg,
    fontSize: 14,
    fontWeight: '700',
    marginHorizontal: 2,
  },
  powerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  powerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 12,
  },
  powerBtnLabel: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '500',
  },
  timerHeading: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  timerGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  timerChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 9,
  },
  timerChipText: {
    color: COLORS.textSecondary,
    fontSize: 12,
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
    borderRadius: 8,
    padding: 11,
  },
  countdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countdownText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cancelTimerBtn: {
    backgroundColor: COLORS.red,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  cancelTimerText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '600',
  },
  pressed: {
    backgroundColor: COLORS.surfacePressed,
  },
});
