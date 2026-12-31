import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { ProgressBar } from '../components/ProgressBar';
import { StatusBadge } from '../components/StatusBadge';
import { useLegion } from '../context/LegionContext';
import { COLORS, getLoadColor, getTempColor, MODE_META, PowerMode } from '../theme';

interface DashboardScreenProps {
  onOpenConnect: () => void;
  onOpenTools?: () => void;
}

const DEFAULT_MODES: PowerMode[] = ['quiet', 'balanced', 'performance', 'extreme'];

function shortCpuName(full: string): string {
  return full
    .replace(/\(R\)|\(TM\)|Processor|CPU/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortGpuName(full: string): string {
  return full
    .replace(/NVIDIA\s+GeForce\s+/i, '')
    .replace(/\s+Laptop\s+GPU/i, '')
    .trim();
}

function formatNetSpeed(kbps: number | undefined): string {
  const v = kbps ?? 0;
  if (v >= 1024) return `${(v / 1024).toFixed(1)} МБ/с`;
  return `${Math.round(v)} КБ/с`;
}

function formatUptime(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return '—';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}д ${h}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function batteryModeLabel(mode: string | null | undefined, conservation: boolean | null | undefined): string {
  if (mode === 'conservation' || conservation) return 'Консервация 80%';
  if (mode === 'rapidcharge') return 'Быстрая зарядка';
  if (mode === 'normal') return 'Обычная (100%)';
  return 'От сети';
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  onOpenConnect,
  onOpenTools,
}) => {
  const { status, hostName, latencyMs, telemetry, sendCommand, sendCommandAsync, showToast } = useLegion();
  const [refreshing, setRefreshing] = useState(false);
  const [launchingHelpers, setLaunchingHelpers] = useState(false);

  const handleRefresh = () => {
    setRefreshing(true);
    sendCommand('refresh_telemetry', {}, true);
    setTimeout(() => setRefreshing(false), 500);
  };

  const handleLaunchSensors = async (installLhm: boolean) => {
    if (launchingHelpers) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setLaunchingHelpers(true);
    const res = await sendCommandAsync('launch_sensor_apps', { install_lhm: installLhm }, 50000);
    setLaunchingHelpers(false);
    showToast(res.message || (res.ok ? 'Приложения датчиков запущены' : 'Ошибка запуска'), res.ok);
  };

  const modeKey = (telemetry?.power.power_mode || 'balanced') as PowerMode;
  const activeModeMeta = MODE_META[modeKey] || MODE_META.balanced;
  const availableModes: PowerMode[] =
    telemetry?.power.available_modes && telemetry.power.available_modes.length > 0
      ? (telemetry.power.available_modes.filter((m): m is PowerMode => m in MODE_META))
      : DEFAULT_MODES;

  const cpuTemp = telemetry?.cpu.temperature_c ?? null;
  const cpuUsage = telemetry?.cpu.usage_percent ?? 0;
  const gpuTemp = telemetry?.gpu.temperature_c ?? null;
  const gpuUsage = telemetry?.gpu.usage_percent ?? 0;
  const fans = telemetry?.fans;
  const ram = telemetry?.ram;
  const disk = telemetry?.disk;
  const net = telemetry?.network;
  const battery = telemetry?.battery;
  const display = telemetry?.display;
  const helpers = telemetry?.helpers;
  const isMuted = Boolean(telemetry?.audio.muted);

  const batteryColor =
    (battery?.percent ?? 100) <= 20 && !battery?.plugged_in
      ? COLORS.red
      : battery?.power_source === 'battery'
      ? COLORS.amber
      : COLORS.green;

  const needsHelperAction =
    telemetry != null && (cpuTemp == null || !telemetry.power.llt_available);

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={COLORS.textSecondary}
        />
      }
    >
      {/* Compact Header */}
      <View style={styles.header}>
        <Pressable onPress={onOpenConnect} style={styles.headerLeft}>
          <View style={styles.hostRow}>
            <View style={[styles.modeDot, { backgroundColor: activeModeMeta.color }]} />
            <Text style={styles.hostTitle} numberOfLines={1}>
              {hostName}
            </Text>
            <Ionicons name="chevron-down" size={14} color={COLORS.textMuted} />
          </View>
        </Pressable>

        <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
      </View>

      {!telemetry ? (
        <View style={styles.emptyCard}>
          <Ionicons name="laptop-outline" size={28} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>
            {status === 'connected' ? 'Получение телеметрии...' : 'ПК не подключён'}
          </Text>
          <Text style={styles.emptySub}>
            Отсканируйте QR-код из LegionLink PC Agent для доступа к датчикам, управлению и консоли.
          </Text>
          {status !== 'connected' && (
            <Pressable onPress={onOpenConnect} style={styles.connectCta}>
              <Ionicons name="qr-code-outline" size={15} color={COLORS.bg} />
              <Text style={styles.connectCtaText}>Подключить ПК</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          {/* Inline Mode Switcher (Quiet / Balanced / Performance / Extreme / Custom) */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.modeBarScroll}
            style={styles.modeBarWrap}
          >
            {availableModes.map((m) => {
              const meta = MODE_META[m];
              const active = modeKey === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    sendCommand('set_power_mode', { mode: m });
                  }}
                  style={[styles.modePill, active && styles.modePillActive]}
                >
                  <View
                    style={[
                      styles.modePillDot,
                      { backgroundColor: active ? meta.color : COLORS.borderLight },
                    ]}
                  />
                  <Text style={[styles.modePillText, active && styles.modePillTextActive]}>
                    {meta.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* One-Tap Helper Apps Banner if CPU temp or LLT is missing */}
          {needsHelperAction && (
            <View style={styles.helperBanner}>
              <View style={{ flex: 1 }}>
                <Text style={styles.helperTitle}>
                  {!telemetry.power.llt_available
                    ? 'Legion Toolkit не запущен'
                    : 'Датчик температуры CPU не активен'}
                </Text>
                <Text style={styles.helperSub}>
                  {helpers?.sensor_app_installed
                    ? `Запустить ${helpers.sensor_app_name || 'датчики'} и LLT на ПК`
                    : 'Скачать и запустить LibreHardwareMonitor на ПК'}
                </Text>
              </View>
              <Pressable
                onPress={() => handleLaunchSensors(!helpers?.sensor_app_installed)}
                disabled={launchingHelpers}
                style={({ pressed }) => [styles.helperBtn, pressed && { opacity: 0.85 }]}
              >
                {launchingHelpers ? (
                  <ActivityIndicator size="small" color={COLORS.bg} />
                ) : (
                  <Text style={styles.helperBtnText}>
                    {helpers?.sensor_app_installed ? 'Запустить' : 'Включить'}
                  </Text>
                )}
              </Pressable>
            </View>
          )}

          {/* Compact 2x2 Hardware Grid */}
          <View style={styles.gridRow}>
            {/* CPU */}
            <View style={styles.metricTile}>
              <View style={styles.tileTop}>
                <Text style={styles.tileTag}>CPU</Text>
                <Text style={styles.tileSmall}>
                  {fans?.cpu_rpm != null
                    ? `${fans.cpu_rpm} RPM`
                    : telemetry.cpu.freq_mhz
                    ? `${(telemetry.cpu.freq_mhz / 1000).toFixed(2)} ГГц`
                    : `${Math.round(cpuUsage)}%`}
                </Text>
              </View>
              <View style={styles.tileMainRow}>
                <Text style={[styles.tileValue, { color: getTempColor(cpuTemp) }]}>
                  {cpuTemp != null ? `${Math.round(cpuTemp)}°C` : `${Math.round(cpuUsage)}%`}
                </Text>
                {cpuTemp != null && (
                  <Text style={styles.tileSubMetric}>{Math.round(cpuUsage)}%</Text>
                )}
              </View>
              <ProgressBar percent={cpuUsage} color={getLoadColor(cpuUsage)} height={4} />
              <Text style={styles.tileFoot} numberOfLines={1}>
                {shortCpuName(telemetry.cpu.name)}
              </Text>
            </View>

            {/* GPU */}
            <View style={styles.metricTile}>
              <View style={styles.tileTop}>
                <Text style={styles.tileTag}>
                  GPU{telemetry.gpu.pstate ? ` · ${telemetry.gpu.pstate}` : ''}
                </Text>
                <Text style={styles.tileSmall}>
                  {fans?.gpu_rpm != null
                    ? `${fans.gpu_rpm} RPM`
                    : telemetry.gpu.power_w != null
                    ? `${Math.round(telemetry.gpu.power_w)} Вт`
                    : telemetry.gpu.available
                    ? 'Active'
                    : 'Sleep'}
                </Text>
              </View>
              <View style={styles.tileMainRow}>
                <Text style={[styles.tileValue, { color: getTempColor(gpuTemp) }]}>
                  {gpuTemp != null
                    ? `${Math.round(gpuTemp)}°C`
                    : telemetry.gpu.available
                    ? `${Math.round(gpuUsage)}%`
                    : 'iGPU'}
                </Text>
                {telemetry.gpu.available && (
                  <Text style={styles.tileSubMetric}>
                    {telemetry.gpu.power_w != null
                      ? `${Math.round(telemetry.gpu.power_w)}Вт`
                      : `${Math.round(gpuUsage)}%`}
                  </Text>
                )}
              </View>
              <ProgressBar
                percent={gpuUsage}
                color={telemetry.gpu.available ? getLoadColor(gpuUsage) : COLORS.textMuted}
                height={4}
              />
              <Text style={styles.tileFoot} numberOfLines={1}>
                {telemetry.gpu.available && telemetry.gpu.vram_total_gb > 0
                  ? `VRAM ${telemetry.gpu.vram_used_gb.toFixed(1)}/${telemetry.gpu.vram_total_gb.toFixed(0)} ГБ`
                  : shortGpuName(telemetry.gpu.name)}
              </Text>
            </View>
          </View>

          <View style={styles.gridRow}>
            {/* RAM */}
            <View style={styles.metricTile}>
              <View style={styles.tileTop}>
                <Text style={styles.tileTag}>ОЗУ</Text>
                <Text style={styles.tileSmall}>
                  {ram ? `${ram.used_gb.toFixed(1)}/${ram.total_gb.toFixed(0)} ГБ` : '—'}
                </Text>
              </View>
              <View style={styles.tileMainRow}>
                <Text style={styles.tileValue}>{Math.round(ram?.percent ?? 0)}%</Text>
                <Text style={styles.tileSubMetric}>
                  своб. {ram?.available_gb.toFixed(1)} ГБ
                </Text>
              </View>
              <ProgressBar
                percent={ram?.percent ?? 0}
                color={(ram?.percent ?? 0) >= 85 ? COLORS.red : COLORS.textPrimary}
                height={4}
              />
            </View>

            {/* Disk & Network */}
            <View style={styles.metricTile}>
              <View style={styles.tileTop}>
                <Text style={styles.tileTag}>СЕТЬ / ДИСК</Text>
                <Text style={styles.tileSmall}>
                  {disk && disk.total_gb > 0 ? `C: ${Math.round(disk.percent)}%` : '—'}
                </Text>
              </View>
              <View style={styles.netRow}>
                <Text style={styles.netText}>↓ {formatNetSpeed(net?.rx_kbps)}</Text>
                <Text style={styles.netTextMuted}>↑ {formatNetSpeed(net?.tx_kbps)}</Text>
              </View>
              <ProgressBar
                percent={disk?.percent ?? 0}
                color={(disk?.percent ?? 0) >= 90 ? COLORS.red : COLORS.textSecondary}
                height={4}
              />
              <Text style={styles.tileFoot} numberOfLines={1}>
                {disk && disk.total_gb > 0
                  ? `Свободно ${disk.free_gb.toFixed(0)} ГБ из ${disk.total_gb.toFixed(0)}`
                  : 'Диск C:'}
              </Text>
            </View>
          </View>

          {/* Detailed Battery Health & Capacity Card (matching LLT Battery screen) */}
          {battery?.present && (
            <View style={styles.batteryCard}>
              <View style={styles.tileTop}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.tileTag}>АККУМУЛЯТОР</Text>
                  <Text style={[styles.batBadge, { color: batteryColor }]}>
                    {battery.percent}%
                  </Text>
                </View>
                <Text style={styles.tileSmall}>
                  {battery.plugged_in
                    ? batteryModeLabel(telemetry.power.battery_mode, telemetry.power.conservation_mode)
                    : battery.time_left_min
                    ? `~${Math.floor(battery.time_left_min / 60)}ч ${battery.time_left_min % 60}м`
                    : 'От батареи'}
                </Text>
              </View>

              <View style={styles.batGrid}>
                <View style={styles.batCell}>
                  <Text style={styles.batCellLbl}>ТЕМП.</Text>
                  <Text style={styles.batCellVal}>
                    {battery.temperature_c != null ? `${battery.temperature_c.toFixed(1)}°C` : '—'}
                  </Text>
                </View>
                <View style={styles.batCell}>
                  <Text style={styles.batCellLbl}>МОЩН.</Text>
                  <Text style={styles.batCellVal}>
                    {battery.charge_rate_w != null
                      ? `${battery.charge_rate_w > 0 ? '+' : ''}${battery.charge_rate_w.toFixed(1)} Вт`
                      : '0.0 Вт'}
                  </Text>
                </View>
                <View style={styles.batCell}>
                  <Text style={styles.batCellLbl}>ЁМКОСТЬ</Text>
                  <Text style={styles.batCellVal}>
                    {battery.current_wh != null
                      ? `${battery.current_wh.toFixed(1)} Wh`
                      : `${battery.percent}%`}
                  </Text>
                </View>
                <View style={styles.batCell}>
                  <Text style={styles.batCellLbl}>ИЗНОС / ЗДОР.</Text>
                  <Text style={[styles.batCellVal, { color: COLORS.green }]}>
                    {battery.health_percent != null ? `${battery.health_percent.toFixed(1)}%` : '—'}
                  </Text>
                </View>
              </View>

              {(battery.full_charge_wh != null || battery.cycle_count != null) && (
                <Text style={styles.tileFoot}>
                  {battery.full_charge_wh != null && battery.design_wh != null
                    ? `Полная: ${battery.full_charge_wh.toFixed(2)} Wh / Расч.: ${battery.design_wh.toFixed(2)} Wh`
                    : ''}
                  {battery.cycle_count != null ? `  ·  Циклы: ${battery.cycle_count}` : ''}
                </Text>
              )}
            </View>
          )}

          {/* Compact 3-Column Status Strip: Display, Fans, Uptime */}
          <View style={styles.stripRow}>
            <View style={styles.miniStat}>
              <Text style={styles.miniLabel}>ЭКРАН</Text>
              <Text style={styles.miniVal}>
                {display?.refresh_rate_hz ? `${display.refresh_rate_hz} Гц` : '—'}
              </Text>
              <Text style={styles.miniSub} numberOfLines={1}>
                {display?.brightness != null
                  ? `Ярк. ${display.brightness}%${telemetry.legion?.hdr ? ' · HDR' : ''}`
                  : `${display?.width ?? ''}×${display?.height ?? ''}`}
              </Text>
            </View>

            <View style={styles.miniStat}>
              <Text style={styles.miniLabel}>КУЛЕРЫ</Text>
              <Text style={styles.miniVal}>
                {fans?.cpu_rpm != null ? `${fans.cpu_rpm}` : '—'}
              </Text>
              <Text style={styles.miniSub} numberOfLines={1}>
                {fans?.gpu_rpm != null ? `GPU ${fans.gpu_rpm} RPM` : 'LLT RPM'}
              </Text>
            </View>

            <View style={styles.miniStat}>
              <Text style={styles.miniLabel}>АПТАЙМ</Text>
              <Text style={styles.miniVal}>
                {formatUptime(telemetry.system.uptime_sec)}
              </Text>
              <Text style={styles.miniSub} numberOfLines={1}>
                {isMuted ? 'Звук выкл' : `Звук ${telemetry.audio.volume ?? '—'}%`}
              </Text>
            </View>
          </View>

          {/* Inline Quick Controls Strip */}
          <View style={styles.quickDock}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                sendCommand('volume_down', { step: 5 }, true);
              }}
              style={({ pressed }) => [styles.dockBtn, pressed && styles.pressed]}
            >
              <Ionicons name="volume-low-outline" size={17} color={COLORS.textPrimary} />
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                sendCommand('volume_mute');
              }}
              style={({ pressed }) => [
                styles.dockBtn,
                isMuted && styles.dockBtnDanger,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name={isMuted ? 'volume-mute' : 'volume-off-outline'}
                size={16}
                color={isMuted ? COLORS.red : COLORS.textPrimary}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                sendCommand('volume_up', { step: 5 }, true);
              }}
              style={({ pressed }) => [styles.dockBtn, pressed && styles.pressed]}
            >
              <Ionicons name="volume-high-outline" size={17} color={COLORS.textPrimary} />
            </Pressable>

            <View style={styles.dockSep} />

            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                sendCommand('media_prev');
              }}
              style={({ pressed }) => [styles.dockBtn, pressed && styles.pressed]}
            >
              <Ionicons name="play-skip-back" size={15} color={COLORS.textPrimary} />
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                sendCommand('media_play_pause');
              }}
              style={({ pressed }) => [styles.dockBtnPrimary, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name="play" size={15} color={COLORS.bg} />
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                sendCommand('media_next');
              }}
              style={({ pressed }) => [styles.dockBtn, pressed && styles.pressed]}
            >
              <Ionicons name="play-skip-forward" size={15} color={COLORS.textPrimary} />
            </Pressable>

            {onOpenTools && (
              <>
                <View style={styles.dockSep} />
                <Pressable
                  onPress={onOpenTools}
                  style={({ pressed }) => [styles.dockBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="terminal-outline" size={16} color={COLORS.textPrimary} />
                </Pressable>
              </>
            )}
          </View>
        </>
      )}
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
    gap: 8,
    marginBottom: 2,
  },
  headerLeft: { flex: 1 },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  hostTitle: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 20,
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  connectCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 7,
    paddingVertical: 9,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  connectCtaText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '600',
  },
  modeBarWrap: {
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modeBarScroll: {
    flexGrow: 1,
    flexDirection: 'row',
    padding: 3,
    gap: 3,
  },
  modePill: {
    flex: 1,
    minWidth: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  modePillActive: {
    backgroundColor: COLORS.surfaceElevated,
  },
  modePillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  modePillText: {
    color: COLORS.textSecondary,
    fontSize: 11.5,
    fontWeight: '500',
  },
  modePillTextActive: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  helperBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.amberSoft,
    borderWidth: 1,
    borderColor: 'rgba(229, 160, 13, 0.35)',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  helperTitle: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  helperSub: {
    color: COLORS.textSecondary,
    fontSize: 10.5,
    marginTop: 1,
  },
  helperBtn: {
    backgroundColor: COLORS.textPrimary,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    minWidth: 82,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helperBtnText: {
    color: COLORS.bg,
    fontSize: 11.5,
    fontWeight: '600',
  },
  gridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  metricTile: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    gap: 6,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tileTag: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  tileSmall: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  tileMainRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 4,
  },
  tileValue: {
    color: COLORS.textPrimary,
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  tileSubMetric: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  tileFoot: {
    color: COLORS.textMuted,
    fontSize: 10,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  netRow: {
    gap: 1,
  },
  netText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  netTextMuted: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  batteryCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 11,
    gap: 7,
  },
  batBadge: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  batGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  batCell: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  batCellLbl: {
    color: COLORS.textMuted,
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  batCellVal: {
    color: COLORS.textPrimary,
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  stripRow: {
    flexDirection: 'row',
    gap: 8,
  },
  miniStat: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 2,
  },
  miniLabel: {
    color: COLORS.textMuted,
    fontSize: 9.5,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  miniVal: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  miniSub: {
    color: COLORS.textSecondary,
    fontSize: 10,
    fontWeight: '400',
  },
  quickDock: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 5,
    gap: 5,
  },
  dockBtn: {
    flex: 1,
    height: 36,
    borderRadius: 6,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockBtnPrimary: {
    flex: 1.15,
    height: 36,
    borderRadius: 6,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockBtnDanger: {
    backgroundColor: COLORS.redSoft,
  },
  dockSep: {
    width: 1,
    height: 20,
    backgroundColor: COLORS.borderLight,
    marginHorizontal: 1,
  },
  pressed: {
    backgroundColor: COLORS.surfacePressed,
  },
});
