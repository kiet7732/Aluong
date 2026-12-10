import { AppTheme, THEME_LIST, ThemeId, THEMES } from './themes';

export { AppTheme, THEME_LIST, ThemeId, THEMES };

export const Colors = THEMES;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const Radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  xxl: 28,
  pill: 999,
} as const;

export const Typography = {
  titleXL: 28,
  titleLg: 18,
  titleMd: 16,
  body: 13.5,
  caption: 11.5,
  micro: 10.5,
} as const;
