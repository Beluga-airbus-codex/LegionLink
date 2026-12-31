import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { useLegion } from '../context/LegionContext';
import { COLORS, getTempColor, MODE_META, PowerMode } from '../theme';
import { getIslandLayoutMetrics } from '../utils/device';

interface DynamicIslandHUDProps {
  onOpenConnect: () => void;
}

const DEFAULT_MODES: PowerMode[] = ['quiet', 'balanced', 'performance', 'extreme'];

export const DynamicIslandHUD: React.FC<DynamicIslandHUDProps> = ({ onOpenConnect }) => {
  const insets = useSafeAreaInsets();
  const {
    status,
    hostName,
    activeTransport,
    latencyMs,
    telemetry,
    toast,
    liveIslandSupported,
    liveIslandActive,
    toggleLiveIsland,
    sendCommand,
  } = useLegion();

  const [expanded, setExpanded] = useState(false);
  const expandAnim = useRef(new Animated.Value(0)).current;
  const metrics = getIslandLayoutMetrics(insets.top);

  useEffect(() => {
    Animated.spring(expandAnim, {
      toValue: expanded ? 1 : 0,
      useNativeDriver: true,
      damping: 20,
      stiffness: 260,
      mass: 0.85,
    }).start();
  }, [expanded, expandAnim]);

  const modeKey = (telemetry?.power.power_mode || 'balanced') as PowerMode;
  const modeMeta = MODE_META[modeKey] || MODE_META.balanced;
  const cpuTemp = telemetry?.cpu.temperature_c ?? null;
  const cpuUsage = Math.round(telemetry?.cpu.usage_percent ?? 0);
  const gpuTemp = telemetry?.gpu.temperature_c ?? null;
  const gpuUsage = Math.round(telemetry?.gpu.usage_percent ?? 0);
  const ramPct = Math.round(telemetry?.ram.percent ?? 0);
  const batPct = telemetry?.battery.percent ?? 100;
  const isMuted = Boolean(telemetry?.audio.muted);
  const isConnected = status === 'connected';

  const statusDotColor =
    status === 'connected'
      ? modeMeta.color
      : status === 'connecting'
      ? COLORS.amber
      : status === 'error'
      ? COLORS.red
      : COLORS.textMuted;

  const handleToggleExpand = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setExpanded((v) => !v);
  };

  const handleQuickCmd = (action: string, params: Record<string, unknown> = {}) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    sendCommand(action, params);
  };

  const topOffset = metrics.hasDynamicIsland ? insets.top + 2 : Math.max(8, insets.top + 4);

  const scaleAnim = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1],
  });

  const translateYAnim = expandAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-12, 0],
  });

  return (
    <>
      {/* Dimmed backdrop when Island panel is expanded */}
      {expanded && (
        <Pressable
          onPress={() => setExpanded(false)}
          style={styles.backdrop}
        />
      )}

      {/* Floating Dynamic Island Container */}
      <View
        style={[styles.anchor, { top: topOffset }]}
        pointerEvents="box-none"
      >
        {!expanded ? (
          /* Collapsed Dynamic Island Pill (also morphs to show command toasts!) */
          <Pressable
            onPress={handleToggleExpand}
            onLongPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onOpenConnect();
            }}
            style={({ pressed }) => [
              styles.pill,
              toast && styles.pillToast,
              pressed && { transform: [{ scale: 0.97 }] },
            ]}
          >
            {toast ? (
              <View style={styles.toastRow}>
                <Ionicons
                  name={toast.ok ? 'checkmark-circle' : 'alert-circle'}
                  size={14}
                  color={toast.ok ? COLORS.green : COLORS.red}
                />
                <Text style={styles.toastText} numberOfLines={1}>
                  {toast.text}
                </Text>
              </View>
            ) : (
              <View style={styles.pillRow}>
                <View style={[styles.ledDot, { backgroundColor: statusDotColor }]} />

                {isConnected && telemetry ? (
                  <>
                    <Text style={[styles.pillMetric, { color: getTempColor(cpuTemp) }]}>
                      C {cpuTemp != null ? `${Math.round(cpuTemp)}°` : `${cpuUsage}%`}
                    </Text>
                    <View style={styles.pillSep} />
                    <Text
                      style={[
                        styles.pillMetric,
                        { color: gpuTemp != null ? getTempColor(gpuTemp) : COLORS.textSecondary },
                      ]}
                    >
                      G {gpuTemp != null ? `${Math.round(gpuTemp)}°` : `${gpuUsage}%`}
                    </Text>
                    <View style={styles.pillSep} />
                    <Text style={styles.pillPing}>
                      {latencyMs != null ? `${latencyMs}ms` : activeTransport === 'internet' ? 'WEB' : 'LAN'}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.pillOfflineText} numberOfLines={1}>
                    {status === 'connecting'
                      ? 'Подключение...'
                      : status === 'error'
                      ? 'Ошибка связи'
                      : 'LegionLink · Офлайн'}
                  </Text>
                )}

                {liveIslandActive && (
                  <View style={styles.liveBadgeDot} />
                )}
              </View>
            )}
          </Pressable>
        ) : (
          /* Expanded Dynamic Island Interactive Panel */
          <Animated.View
            style={[
              styles.expandedCard,
              {
                opacity: expandAnim,
                transform: [{ scale: scaleAnim }, { translateY: translateYAnim }],
              },
            ]}
          >
            {/* Top Row */}
            <View style={styles.expHeader}>
              <Pressable
                onPress={() => {
                  setExpanded(false);
                  onOpenConnect();
                }}
                style={styles.expTitleWrap}
              >
                <View style={[styles.ledDot, { backgroundColor: statusDotColor }]} />
                <Text style={styles.expHost} numberOfLines={1}>
                  {hostName}
                </Text>
                <Text style={styles.expModeText}>
                  · {isConnected ? modeMeta.label : 'Офлайн'}
                </Text>
              </Pressable>

              <Pressable onPress={handleToggleExpand} hitSlop={10} style={styles.closeBtn}>
                <Ionicons name="chevron-up" size={16} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            {/* Live Hardware Telemetry Strip */}
            <View style={styles.expMetricsRow}>
              <View style={styles.expMetricBox}>
                <Text style={styles.expMetricLabel}>CPU</Text>
                <Text style={[styles.expMetricVal, { color: getTempColor(cpuTemp) }]}>
                  {cpuTemp != null ? `${Math.round(cpuTemp)}°` : `${cpuUsage}%`}
                </Text>
                <Text style={styles.expMetricSub}>{cpuUsage}%</Text>
              </View>
              <View style={styles.expMetricBox}>
                <Text style={styles.expMetricLabel}>GPU</Text>
                <Text style={[styles.expMetricVal, { color: getTempColor(gpuTemp) }]}>
                  {gpuTemp != null ? `${Math.round(gpuTemp)}°` : `${gpuUsage}%`}
                </Text>
                <Text style={styles.expMetricSub}>{gpuUsage}%</Text>
              </View>
              <View style={styles.expMetricBox}>
                <Text style={styles.expMetricLabel}>ОЗУ</Text>
                <Text style={styles.expMetricVal}>{ramPct}%</Text>
                <Text style={styles.expMetricSub}>
                  {telemetry ? `${telemetry.ram.used_gb.toFixed(0)}ГБ` : '—'}
                </Text>
              </View>
              <View style={styles.expMetricBox}>
                <Text style={styles.expMetricLabel}>АКБ</Text>
                <Text style={[styles.expMetricVal, { color: COLORS.green }]}>{batPct}%</Text>
                <Text style={styles.expMetricSub}>
                  {latencyMs != null ? `${latencyMs}ms` : '—'}
                </Text>
              </View>
            </View>

            {/* Quick Mode Switch */}
            <View style={styles.expModesRow}>
              {(telemetry?.power.available_modes?.filter((m): m is PowerMode => m in MODE_META) || DEFAULT_MODES)
                .slice(0, 4)
                .map((m) => {
                  const meta = MODE_META[m];
                  const active = modeKey === m && isConnected;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => handleQuickCmd('set_power_mode', { mode: m })}
                      style={[styles.expModeBtn, active && styles.expModeBtnActive]}
                    >
                      <View
                        style={[
                          styles.expModeLed,
                          { backgroundColor: active ? meta.color : COLORS.borderLight },
                        ]}
                      />
                      <Text style={[styles.expModeBtnText, active && styles.expModeBtnTextActive]}>
                        {meta.shortLabel}
                      </Text>
                    </Pressable>
                  );
                })}
            </View>

            {/* Quick Actions Row */}
            <View style={styles.expActionsRow}>
              <Pressable
                onPress={() => handleQuickCmd('volume_mute')}
                style={[styles.expActionBtn, isMuted && styles.expActionBtnDanger]}
              >
                <Ionicons
                  name={isMuted ? 'volume-mute' : 'volume-high-outline'}
                  size={15}
                  color={isMuted ? COLORS.red : COLORS.textPrimary}
                />
                <Text style={styles.expActionText}>{isMuted ? 'Вкл' : 'Мут'}</Text>
              </Pressable>

              <Pressable
                onPress={() => handleQuickCmd('media_play_pause')}
                style={styles.expActionBtn}
              >
                <Ionicons name="play-outline" size={15} color={COLORS.textPrimary} />
                <Text style={styles.expActionText}>Пауза</Text>
              </Pressable>

              <Pressable
                onPress={() => handleQuickCmd('monitor_off')}
                style={styles.expActionBtn}
              >
                <Ionicons name="eye-off-outline" size={15} color={COLORS.textPrimary} />
                <Text style={styles.expActionText}>Экран</Text>
              </Pressable>

              <Pressable
                onPress={() => handleQuickCmd('system_lock')}
                style={styles.expActionBtn}
              >
                <Ionicons name="lock-closed-outline" size={15} color={COLORS.textPrimary} />
                <Text style={styles.expActionText}>Блок</Text>
              </Pressable>
            </View>

            {/* System iOS Live Activity (Dynamic Island) Toggle */}
            {Platform.OS === 'ios' && (
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  toggleLiveIsland();
                }}
                style={[styles.liveRow, liveIslandActive && styles.liveRowActive]}
              >
                <View style={styles.liveRowLeft}>
                  <View
                    style={[
                      styles.liveIndicator,
                      { backgroundColor: liveIslandActive ? COLORS.green : COLORS.textMuted },
                    ]}
                  />
                  <Text style={styles.liveRowText}>
                    Системный Dynamic Island (Live Activity)
                  </Text>
                </View>
                <Text style={[styles.liveRowState, liveIslandActive && { color: COLORS.green }]}>
                  {liveIslandActive
                    ? 'ВКЛ'
                    : liveIslandSupported
                    ? 'ВЫКЛ'
                    : 'iOS 16.2+'}
                </Text>
              </Pressable>
            )}
          </Animated.View>
        )}
      </View>
    </>
  );
};

export const ISLAND_HUD_HEIGHT = 42;

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
    zIndex: 90,
  },
  anchor: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    zIndex: 100,
  },
  pill: {
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#222226',
    borderRadius: 999,
    height: 32,
    paddingHorizontal: 13,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 196,
    maxWidth: '94%',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  pillToast: {
    borderColor: '#34343B',
    paddingHorizontal: 14,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  toastRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toastText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
  ledDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  pillMetric: {
    fontSize: 11.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  pillSep: {
    width: 1,
    height: 10,
    backgroundColor: '#2A2A30',
  },
  pillPing: {
    color: COLORS.textSecondary,
    fontSize: 10.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  pillOfflineText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  liveBadgeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COLORS.green,
    marginLeft: 1,
  },
  expandedCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#000000',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#27272C',
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.7,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
  },
  expHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  expTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  expHost: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  expModeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#161619',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expMetricsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  expMetricBox: {
    flex: 1,
    backgroundColor: '#111114',
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: 'center',
    gap: 1,
  },
  expMetricLabel: {
    color: COLORS.textMuted,
    fontSize: 9.5,
    fontWeight: '600',
  },
  expMetricVal: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  expMetricSub: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  expModesRow: {
    flexDirection: 'row',
    gap: 6,
  },
  expModeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#111114',
    borderWidth: 1,
    borderColor: '#1E1E22',
    borderRadius: 10,
    paddingVertical: 8,
  },
  expModeBtnActive: {
    backgroundColor: '#1D1D21',
    borderColor: '#34343B',
  },
  expModeLed: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  expModeBtnText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  expModeBtnTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  expActionsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  expActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#141417',
    borderRadius: 10,
    paddingVertical: 8,
  },
  expActionBtnDanger: {
    backgroundColor: COLORS.redSoft,
  },
  expActionText: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '500',
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111114',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  liveRowActive: {
    backgroundColor: 'rgba(48, 164, 108, 0.12)',
  },
  liveRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveRowText: {
    color: COLORS.textPrimary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  liveRowState: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
});
