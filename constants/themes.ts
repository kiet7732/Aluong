export type ThemeId = 'sunrise' | 'emerald' | 'sky' | 'midnight';

export interface AppTheme {
  id: ThemeId;
  isDark: boolean;
  name: string;
  shortTag: string;
  subtitle: string;
  hexLabel: string;
  // Core brand & containers (Material 3 tonal hierarchy + WCAG AA/AAA contrast)
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  primaryFixed: string;
  onPrimaryFixed: string;
  secondary: string;
  secondaryContainer: string;
  secondaryFixed: string;
  onSecondaryFixed: string;
  tertiary: string;
  tertiaryContainer: string;
  tertiaryFixed: string;
  onTertiaryFixed: string;
  // Surfaces (60% tinted off-white / obsidian neutral hierarchy)
  surface: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  // Gradients, Glass & Status
  heroGradient: readonly [string, string, string];
  buttonGradient: readonly [string, string];
  glassBackground: string;
  glassBorder: string;
  shadowColor: string;
  statusUnpaid: string;
  statusUnpaidBg: string;
  statusPaid: string;
  statusPaidBg: string;
  danger: string;
  dangerBg: string;
}

export const THEMES: Record<ThemeId, AppTheme> = {
  sunrise: {
    id: 'sunrise',
    isDark: false,
    name: 'Bình Minh Hi Vọng',
    shortTag: 'Sunrise',
    subtitle: 'Ấm áp, rạng rỡ & truyền năng lượng',
    hexLabel: '#F97316',
    primary: '#C2410C',
    onPrimary: '#FFFFFF',
    primaryContainer: '#EA580C',
    onPrimaryContainer: '#431407',
    primaryFixed: '#FFEDD5',
    onPrimaryFixed: '#7C2D12',
    secondary: '#B45309',
    secondaryContainer: '#F59E0B',
    secondaryFixed: '#FEF3C7',
    onSecondaryFixed: '#451A03',
    tertiary: '#0F766E',
    tertiaryContainer: '#14B8A6',
    tertiaryFixed: '#CCFBF1',
    onTertiaryFixed: '#134E4A',
    // Warm Porcelain Ivory neutrals (reduces glare, lets white cards float cleanly)
    surface: '#FBF8F5',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#F5EFEA',
    surfaceContainer: '#EFE6DF',
    surfaceContainerHigh: '#E7DCD3',
    onSurface: '#1C1917',
    onSurfaceVariant: '#57534E',
    outline: '#857C75',
    outlineVariant: '#E5D8CE',
    heroGradient: ['#EA580C', '#F97316', '#F59E0B'],
    buttonGradient: ['#EA580C', '#F97316'],
    glassBackground: 'rgba(255, 252, 249, 0.86)',
    glassBorder: 'rgba(255, 255, 255, 0.94)',
    shadowColor: '#EA580C',
    statusUnpaid: '#B45309',
    statusUnpaidBg: '#FEF3C7',
    statusPaid: '#047857',
    statusPaidBg: '#DCFCE7',
    danger: '#B91C1C',
    dangerBg: '#FEE2E2',
  },
  emerald: {
    id: 'emerald',
    isDark: false,
    name: 'Chồi Non Hi Vọng',
    shortTag: 'Emerald',
    subtitle: 'Tươi mới, thịnh vượng & dịu mắt',
    hexLabel: '#059669',
    primary: '#047857',
    onPrimary: '#FFFFFF',
    primaryContainer: '#059669',
    onPrimaryContainer: '#022C22',
    primaryFixed: '#D1FAE5',
    onPrimaryFixed: '#064E3B',
    secondary: '#0F766E',
    secondaryContainer: '#14B8A6',
    secondaryFixed: '#CCFBF1',
    onSecondaryFixed: '#134E4A',
    tertiary: '#B45309',
    tertiaryContainer: '#F59E0B',
    tertiaryFixed: '#FEF3C7',
    onTertiaryFixed: '#451A03',
    // Whisper-Sage Alabaster neutrals (clean botanical fintech feel, zero neon glare)
    surface: '#F4F9F6',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#EBF4EF',
    surfaceContainer: '#E2EFE8',
    surfaceContainerHigh: '#D6E7DE',
    onSurface: '#0F1F18',
    onSurfaceVariant: '#42584D',
    outline: '#6E8579',
    outlineVariant: '#CFE0D7',
    heroGradient: ['#047857', '#059669', '#10B981'],
    buttonGradient: ['#059669', '#10B981'],
    glassBackground: 'rgba(250, 254, 251, 0.86)',
    glassBorder: 'rgba(255, 255, 255, 0.94)',
    shadowColor: '#059669',
    statusUnpaid: '#B45309',
    statusUnpaidBg: '#FEF3C7',
    statusPaid: '#047857',
    statusPaidBg: '#D1FAE5',
    danger: '#B91C1C',
    dangerBg: '#FEE2E2',
  },
  sky: {
    id: 'sky',
    isDark: false,
    name: 'Chân Trời Hi Vọng',
    shortTag: 'Sky',
    subtitle: 'Trong trẻo, tin cậy & bình an',
    hexLabel: '#0284C7',
    primary: '#0369A1',
    onPrimary: '#FFFFFF',
    primaryContainer: '#0275B8',
    onPrimaryContainer: '#F0F9FF',
    primaryFixed: '#E0F2FE',
    onPrimaryFixed: '#0C4A6E',
    secondary: '#4F46E5',
    secondaryContainer: '#6366F1',
    secondaryFixed: '#E0E7FF',
    onSecondaryFixed: '#312E81',
    tertiary: '#0F766E',
    tertiaryContainer: '#14B8A6',
    tertiaryFixed: '#CCFBF1',
    onTertiaryFixed: '#134E4A',
    // Airy Morning Sky-Mist neutrals (Apple/Linear clarity)
    surface: '#F4F8FC',
    surfaceContainerLowest: '#FFFFFF',
    surfaceContainerLow: '#EBF2F9',
    surfaceContainer: '#E2ECF6',
    surfaceContainerHigh: '#D7E4F1',
    onSurface: '#0F172A',
    onSurfaceVariant: '#475569',
    outline: '#64748B',
    outlineVariant: '#CBD5E1',
    heroGradient: ['#0369A1', '#0284C7', '#0EA5E9'],
    buttonGradient: ['#0284C7', '#0EA5E9'],
    glassBackground: 'rgba(250, 253, 255, 0.88)',
    glassBorder: 'rgba(255, 255, 255, 0.95)',
    shadowColor: '#0284C7',
    statusUnpaid: '#B45309',
    statusUnpaidBg: '#FEF3C7',
    statusPaid: '#047857',
    statusPaidBg: '#DCFCE7',
    danger: '#B91C1C',
    dangerBg: '#FEE2E2',
  },
  midnight: {
    id: 'midnight',
    isDark: true,
    name: 'Đêm Tĩnh Lặng',
    shortTag: 'Midnight',
    subtitle: 'Sang trọng, dịu mắt & tương phản chuẩn OLED',
    hexLabel: '#0A0D14',
    // Desaturated-luminous accents (zero OLED halation, WCAG AAA >= 7:1 on dark surfaces)
    primary: '#60A5FA',
    onPrimary: '#FFFFFF',
    primaryContainer: '#2563EB',
    onPrimaryContainer: '#EFF6FF',
    primaryFixed: '#172554',
    onPrimaryFixed: '#BFDBFE',
    secondary: '#A78BFA',
    secondaryContainer: '#8B5CF6',
    secondaryFixed: 'rgba(167, 139, 250, 0.16)',
    onSecondaryFixed: '#DDD6FE',
    tertiary: '#34D399',
    tertiaryContainer: '#10B981',
    tertiaryFixed: 'rgba(52, 211, 153, 0.15)',
    onTertiaryFixed: '#A7F3D0',
    // 5-step Obsidian-Slate elevation hierarchy (high clarity for cards, sheets & inputs)
    surface: '#090C14',
    surfaceContainerLowest: '#161E2E',
    surfaceContainerLow: '#1F2A40',
    surfaceContainer: '#283652',
    surfaceContainerHigh: '#334568',
    onSurface: '#F8FAFC',
    onSurfaceVariant: '#CBD5E1',
    outline: '#94A3B8',
    outlineVariant: '#3E5073',
    // Deep Luxury Sapphire-Indigo hero & sleek blue-indigo CTA
    heroGradient: ['#1E3A8A', '#2563EB', '#4F46E5'],
    buttonGradient: ['#3B82F6', '#6366F1'],
    glassBackground: 'rgba(22, 30, 46, 0.96)',
    glassBorder: 'rgba(148, 163, 184, 0.34)',
    shadowColor: '#000000',
    statusUnpaid: '#FBBF24',
    statusUnpaidBg: 'rgba(251, 191, 36, 0.15)',
    statusPaid: '#34D399',
    statusPaidBg: 'rgba(52, 211, 153, 0.15)',
    danger: '#F87171',
    dangerBg: 'rgba(248, 113, 113, 0.16)',
  },
};

export const THEME_LIST: AppTheme[] = [
  THEMES.sunrise,
  THEMES.emerald,
  THEMES.sky,
  THEMES.midnight,
];
