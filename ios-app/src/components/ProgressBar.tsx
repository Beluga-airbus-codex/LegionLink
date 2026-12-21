import React from 'react';
import { StyleSheet, View } from 'react-native';
import { COLORS } from '../theme';

interface ProgressBarProps {
  percent: number;
  color?: string;
  height?: number;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({
  percent,
  color = COLORS.textPrimary,
  height = 5,
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));

  return (
    <View style={[styles.track, { height, borderRadius: 2 }]}>
      <View
        style={[
          styles.fill,
          {
            width: `${clamped}%`,
            backgroundColor: color,
            height,
            borderRadius: 2,
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  track: {
    width: '100%',
    backgroundColor: COLORS.surfacePressed,
    overflow: 'hidden',
  },
  fill: {},
});
