import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLegion } from '../context/LegionContext';
import { COLORS } from '../theme';
import { ConnectionStatus } from '../types';

interface StatusBadgeProps {
  status: ConnectionStatus;
  latencyMs: number | null;
  onPress?: () => void;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, latencyMs, onPress }) => {
  const { activeTransport } = useLegion();
  const isWeb = activeTransport === 'internet';

  const config = {
    connected: {
      dot: COLORS.green,
      text:
        latencyMs != null
          ? `${isWeb ? 'Web' : 'LAN'} · ${latencyMs} мс`
          : isWeb
          ? 'Web'
          : 'LAN',
      textColor: COLORS.textPrimary,
    },
    connecting: {
      dot: COLORS.amber,
      text: isWeb ? 'Подключение...' : 'Поиск...',
      textColor: COLORS.textSecondary,
    },
    error: {
      dot: COLORS.red,
      text: 'Ошибка',
      textColor: COLORS.red,
    },
    disconnected: {
      dot: COLORS.textMuted,
      text: 'Офлайн',
      textColor: COLORS.textMuted,
    },
  }[status];

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
    >
      <View style={[styles.dot, { backgroundColor: config.dot }]} />
      <Text style={[styles.label, { color: config.textColor }]}>{config.text}</Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    gap: 6,
  },
  pillPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
