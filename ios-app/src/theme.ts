export const COLORS = {
  // Neutral industrial charcoal (no blue-slate tint)
  bg: '#16191D',
  surface: '#21252A',
  surfaceElevated: '#2B3036',
  surfacePressed: '#353A41',
  border: '#343A3B',
  borderLight: '#454B4D',

  textPrimary: '#F3F3F1',
  textSecondary: '#C4CBD5',
  textMuted: '#AEB6C0',

  // Primary monochrome accent
  accent: '#F3F3F1',
  accentSoft: 'rgba(243, 239, 230, 0.10)',

  // Muted power mode indicators
  cyan: '#A7BACB',        // Quiet LED (calm hardware blue)
  cyanSoft: 'rgba(167, 186, 203, 0.12)',
  blue: '#E4E4E7',        // Balanced LED (crisp hardware white)
  blueSoft: 'rgba(228, 228, 231, 0.10)',
  red: '#E0A093',         // Performance LED (signal vermilion)
  redSoft: 'rgba(224, 160, 147, 0.14)',
  orange: '#D8AC88',      // Extreme LED (high-output orange)
  orangeSoft: 'rgba(216, 172, 136, 0.15)',
  purple: '#C1B6CA',      // Custom / GodMode LED (violet)
  purpleSoft: 'rgba(193, 182, 202, 0.15)',

  // Muted semantic indicators
  green: '#ABC6AF',
  greenSoft: 'rgba(171, 198, 175, 0.14)',
  amber: '#DDC597',
  amberSoft: 'rgba(221, 197, 151, 0.14)',
  white: '#FFFFFF',
} as const;

export type PowerMode = 'quiet' | 'balanced' | 'performance' | 'extreme' | 'custom';

export const MODE_META: Record<
  PowerMode,
  {
    label: string;
    subtitle: string;
    shortLabel: string;
    color: string;
    softBg: string;
    icon: string;
  }
> = {
  quiet: {
    label: 'Quiet',
    subtitle: 'Тихий',
    shortLabel: 'Тихий',
    color: COLORS.cyan,
    softBg: COLORS.cyanSoft,
    icon: 'volume-low-outline',
  },
  balanced: {
    label: 'Balanced',
    subtitle: 'Баланс',
    shortLabel: 'Баланс',
    color: COLORS.blue,
    softBg: COLORS.blueSoft,
    icon: 'contrast-outline',
  },
  performance: {
    label: 'Performance',
    subtitle: 'Турбо',
    shortLabel: 'Турбо',
    color: COLORS.red,
    softBg: COLORS.redSoft,
    icon: 'flame-outline',
  },
  extreme: {
    label: 'Extreme',
    subtitle: 'Экстрим',
    shortLabel: 'Экстрим',
    color: COLORS.orange,
    softBg: COLORS.orangeSoft,
    icon: 'flash-outline',
  },
  custom: {
    label: 'Custom',
    subtitle: 'Свой',
    shortLabel: 'Свой',
    color: COLORS.purple,
    softBg: COLORS.purpleSoft,
    icon: 'options-outline',
  },
};

export function getTempColor(tempC: number | null | undefined): string {
  if (tempC == null) return COLORS.textMuted;
  if (tempC >= 85) return COLORS.red;
  if (tempC >= 72) return COLORS.amber;
  return COLORS.textPrimary;
}

export function getLoadColor(percent: number | null | undefined): string {
  if (percent == null) return COLORS.textSecondary;
  if (percent >= 85) return COLORS.red;
  if (percent >= 65) return COLORS.amber;
  return COLORS.textPrimary;
}
