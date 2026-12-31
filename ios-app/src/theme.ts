export const COLORS = {
  // Neutral industrial charcoal (no blue-slate tint)
  bg: '#0C0C0E',
  surface: '#141416',
  surfaceElevated: '#1C1C1F',
  surfacePressed: '#26262A',
  border: '#232327',
  borderLight: '#323238',

  textPrimary: '#F4F4F5',
  textSecondary: '#A1A1AA',
  textMuted: '#686870',

  // Primary monochrome accent
  accent: '#F4F4F5',
  accentSoft: 'rgba(244, 244, 245, 0.10)',

  // Hardware LED palette (matches real Lenovo Legion power button LEDs)
  cyan: '#4C9AFF',        // Quiet LED (calm hardware blue)
  cyanSoft: 'rgba(76, 154, 255, 0.12)',
  blue: '#E4E4E7',        // Balanced LED (crisp hardware white)
  blueSoft: 'rgba(228, 228, 231, 0.10)',
  red: '#E5484D',         // Performance LED (signal vermilion)
  redSoft: 'rgba(229, 72, 77, 0.14)',
  orange: '#FF6B00',      // Extreme LED (high-output orange)
  orangeSoft: 'rgba(255, 107, 0, 0.15)',
  purple: '#9E8CFC',      // Custom / GodMode LED (violet)
  purpleSoft: 'rgba(158, 140, 252, 0.15)',

  // Muted semantic indicators
  green: '#30A46C',
  greenSoft: 'rgba(48, 164, 108, 0.14)',
  amber: '#E5A00D',
  amberSoft: 'rgba(229, 160, 13, 0.14)',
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
