import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { CircularGauge } from '../components/CircularGauge';
import { ProgressBar } from '../components/ProgressBar';
import { StatusBadge } from '../components/StatusBadge';
import { useLegion } from '../context/LegionContext';
import { COLORS, getLoadColor, getTempColor, MODE_META, PowerMode } from '../theme';

interface DashboardScreenProps {
  onOpenConnect: () => void;
}

function shortCpuName(full: string): string {
  return full
    .replace(/\(R\)|\(TM\)|Processor|CPU/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortGpuName(full: string): string {
  return full
    .replace(/NVIDIA\s+GeForce\s+/i, '')
    .replace(/\s+Laptop\s+GPU/i, ' Laptop')
    .trim();
}

function formatMinutes(mins: number | null): string {
  if (mins == null || mins <= 0) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `~${h} ч ${m} мин` : `~${m} мин`;
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({ onOpenConnect }) => {
  const { status, hostName, latencyMs, telemetry, sendCommand } = useLegion();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = () => {
    setRefreshing(true);
    sendCommand('refresh_telemetry', {}, true);
    setTimeout(() => setRefreshing(false), 600);
  };

  const modeKey = (telemetry?.power.power_mode || 'balanced') as PowerMode;
  const activeModeMeta = MODE_META[modeKey] || MODE_META.balanced;

  const cpuTemp = telemetry?.cpu.temperature_c ?? null;
  const cpuUsage = telemetry?.cpu.usage_percent ?? 0;
  const gpuTemp = telemetry?.gpu.temperature_c ?? null;
  const gpuUsage = telemetry?.gpu.usage_percent ?? 0;
  const ram = telemetry?.ram;
  const battery = telemetry?.battery;
  const display = telemetry?.display;

  const batteryColor =
    (battery?.percent ?? 100) <= 20 && !battery?.plugged_in
      ? COLORS.red
      : battery?.power_source === 'battery'
      ? COLORS.amber
      : COLORS.green;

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
      {/* Top Bar */}
      <View style={styles.header}>
        <Pressable onPress={onOpenConnect} style={styles.headerLeft}>
          <View style={styles.hostSwitcherRow}>
            <Text style={styles.hostTitle} numberOfLines={1}>
              {hostName}
            </Text>
            <Ionicons name="chevron-down" size={15} color={COLORS.textMuted} />
          </View>
          <View style={styles.modeTagRow}>
            <View style={[styles.modeDot, { backgroundColor: activeModeMeta.color }]} />
            <Text style={styles.modeTagText}>{activeModeMeta.label}</Text>
            {display?.refresh_rate_hz ? (
              <Text style={styles.hzText}> · {display.refresh_rate_hz} Гц</Text>
            ) : null}
          </View>
        </Pressable>

        <StatusBadge status={status} latencyMs={latencyMs} onPress={onOpenConnect} />
      </View>

      {!telemetry ? (
        <View style={styles.emptyCard}>
          <Ionicons name="laptop-outline" size={32} color={COLORS.textMuted} />
          <Text style={styles.emptyTitle}>
            {status === 'connected' ? 'Получение телеметрии...' : 'ПК не подключён'}
          </Text>
          <Text style={styles.emptySub}>
            Подключитесь к LegionLink PC Agent по QR-коду, чтобы видеть датчики CPU, GPU, памяти и питания.
          </Text>
          {status !== 'connected' && (
            <Pressable onPress={onOpenConnect} style={styles.connectCta}>
              <Ionicons name="qr-code-outline" size={16} color={COLORS.bg} />
              <Text style={styles.connectCtaText}>Подключить ПК</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          {/* CPU & GPU Hardware Panels */}
          <View style={styles.gaugeRow}>
            <View style={styles.gaugeCard}>
              <View style={styles.gaugeCardHeader}>
                <Text style={styles.chipLabel}>CPU</Text>
                {telemetry.cpu.freq_mhz ? (
                  <Text style={styles.chipMetric}>
                    {(telemetry.cpu.freq_mhz / 1000).toFixed(2)} ГГц
                  </Text>
                ) : null}
              </View>

              <CircularGauge
                size={112}
                strokeWidth={5}
                percent={cpuUsage}
                accentColor={getLoadColor(cpuUsage)}
                tempColor={getTempColor(cpuTemp)}
                primaryText={cpuTemp != null ? `${Math.round(cpuTemp)}°C` : `${Math.round(cpuUsage)}%`}
                secondaryText={cpuTemp != null ? `${Math.round(cpuUsage)}% нагрузка` : 'нагрузка'}
              />

              <Text style={styles.hardwareName} numberOfLines={2}>
                {shortCpuName(telemetry.cpu.name)}
              </Text>
              {cpuTemp == null && (
                <Text style={styles.sensorHint}>Запустите LHM для °C</Text>
              )}
            </View>

            <View style={styles.gaugeCard}>
              <View style={styles.gaugeCardHeader}>
                <Text style={styles.chipLabel}>GPU</Text>
                {telemetry.gpu.power_w != null ? (
                  <Text style={styles.chipMetric}>{Math.round(telemetry.gpu.power_w)} Вт</Text>
                ) : null}
              </View>

              <CircularGauge
                size={112}
                strokeWidth={5}
                percent={gpuUsage}
                accentColor={telemetry.gpu.available ? getLoadColor(gpuUsage) : COLORS.textMuted}
                tempColor={getTempColor(gpuTemp)}
                primaryText={
                  gpuTemp != null
                    ? `${Math.round(gpuTemp)}°C`
                    : telemetry.gpu.available
                    ? `${Math.round(gpuUsage)}%`
                    : 'Sleep'
                }
                secondaryText={
                  telemetry.gpu.available ? `${Math.round(gpuUsage)}% нагрузка` : 'Hybrid iGPU'
                }
              />

              <Text style={styles.hardwareName} numberOfLines={2}>
                {shortGpuName(telemetry.gpu.name)}
              </Text>
              {telemetry.gpu.available && telemetry.gpu.vram_total_gb > 0 && (
                <Text style={styles.sensorHint}>
                  VRAM {telemetry.gpu.vram_used_gb.toFixed(1)} / {telemetry.gpu.vram_total_gb.toFixed(0)} ГБ
                </Text>
              )}
            </View>
          </View>

          {/* Memory */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Оперативная память</Text>
              <Text style={styles.bigMetric}>{Math.round(ram?.percent ?? 0)}%</Text>
            </View>

            <ProgressBar
              percent={ram?.percent ?? 0}
              color={(ram?.percent ?? 0) >= 85 ? COLORS.red : COLORS.textPrimary}
              height={5}
            />

            <View style={styles.metaRow}>
              <Text style={styles.metaText}>
                Занято <Text style={styles.metaHighlight}>{ram?.used_gb.toFixed(1)} ГБ</Text> из{' '}
                {ram?.total_gb.toFixed(1)} ГБ
              </Text>
              <Text style={styles.metaText}>Свободно {ram?.available_gb.toFixed(1)} ГБ</Text>
            </View>
          </View>

          {/* Battery & Power */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Питание и батарея</Text>
              <Text style={[styles.bigMetric, { color: batteryColor }]}>
                {battery?.percent ?? 100}%
              </Text>
            </View>

            <ProgressBar
              percent={battery?.percent ?? 100}
              color={batteryColor}
              height={5}
            />

            <View style={styles.kvList}>
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Источник</Text>
                <Text style={styles.kvValue}>
                  {battery?.power_source_label || 'От сети'}
                  {battery?.time_left_min ? ` · ${formatMinutes(battery.time_left_min)}` : ''}
                </Text>
              </View>

              {telemetry.power.conservation_mode && (
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Защита АКБ</Text>
                  <Text style={[styles.kvValue, { color: COLORS.green }]}>Лимит 80%</Text>
                </View>
              )}

              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>План Windows</Text>
                <Text style={styles.kvValue} numberOfLines={1}>
                  {telemetry.power.windows_plan}
                </Text>
              </View>
            </View>
          </View>

          {/* Display & Audio Strip */}
          <View style={styles.stripRow}>
            <View style={styles.stripCard}>
              <Text style={styles.stripLabel}>Дисплей</Text>
              <Text style={styles.stripValue}>
                {display?.refresh_rate_hz ? `${display.refresh_rate_hz} Гц` : '—'}
              </Text>
              <Text style={styles.stripSub}>
                {display?.width && display?.height
                  ? `${display.width}×${display.height}`
                  : 'Разрешение'}
              </Text>
            </View>

            <View style={styles.stripCard}>
              <Text style={styles.stripLabel}>Звук</Text>
              <Text
                style={[
                  styles.stripValue,
                  telemetry.audio.muted && { color: COLORS.red },
                ]}
              >
                {telemetry.audio.muted
                  ? 'Без звука'
                  : telemetry.audio.volume != null
                  ? `${telemetry.audio.volume}%`
                  : '—'}
              </Text>
              <Text style={styles.stripSub}>Системная громкость</Text>
            </View>
          </View>
        </>
      )}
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
  headerLeft: { flex: 1 },
  hostSwitcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  hostTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: -0.3,
  },
  modeTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
  },
  modeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  modeTagText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '500',
  },
  hzText: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 20,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  connectCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.textPrimary,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 18,
    marginTop: 6,
  },
  connectCtaText: {
    color: COLORS.bg,
    fontSize: 13,
    fontWeight: '600',
  },
  gaugeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  gaugeCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  gaugeCardHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chipLabel: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  chipMetric: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  hardwareName: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  sensorHint: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  bigMetric: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  metaHighlight: {
    color: COLORS.textPrimary,
    fontWeight: '600',
  },
  kvList: {
    gap: 7,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  kvLabel: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '400',
  },
  kvValue: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  stripRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stripCard: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    gap: 3,
  },
  stripLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  stripValue: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  stripSub: {
    color: COLORS.textSecondary,
    fontSize: 11,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
});
