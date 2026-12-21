import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { COLORS } from '../theme';

interface CircularGaugeProps {
  size?: number;
  strokeWidth?: number;
  percent: number;           // 0..100 for the ring arc
  accentColor: string;
  primaryText: string;       // e.g. "64°C" or "--°C"
  secondaryText: string;     // e.g. "LOAD 42%"
  tempColor?: string;
}

export const CircularGauge: React.FC<CircularGaugeProps> = ({
  size = 112,
  strokeWidth = 5,
  percent,
  accentColor,
  primaryText,
  secondaryText,
  tempColor,
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 240 / 360;
  const arcLength = circumference * arcFraction;
  const filledLength = arcLength * (clamped / 100);
  const gapLength = circumference - arcLength;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size} style={styles.svg}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={COLORS.borderLight}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${arcLength} ${gapLength}`}
          strokeLinecap="butt"
          transform={`rotate(150 ${size / 2} ${size / 2})`}
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={accentColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${filledLength} ${circumference}`}
          strokeLinecap="butt"
          transform={`rotate(150 ${size / 2} ${size / 2})`}
        />
      </Svg>

      <View style={styles.center}>
        <Text style={[styles.primaryValue, { color: tempColor || COLORS.textPrimary }]}>
          {primaryText}
        </Text>
        <Text style={styles.secondaryLabel}>{secondaryText}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  svg: {
    position: 'absolute',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
  },
  primaryValue: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  secondaryLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
});
