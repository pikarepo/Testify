/**
 * Raw token values for the few places that cannot use `className`:
 * StatusBar, Android ripple colours, splash background and native props.
 * Keep these in sync with `global.css`.
 */
export const palette = {
  light: {
    background: '#f7f8fb',
    surface: '#ffffff',
    surfaceMuted: '#f1f3f8',
    foreground: '#111622',
    mutedForeground: '#687285',
    primary: '#4f46e5',
    primaryForeground: '#ffffff',
    border: '#e2e6ee',
    success: '#15914c',
    warning: '#be6908',
    destructive: '#cd2828',
  },
  dark: {
    background: '#090c14',
    surface: '#121722',
    surfaceMuted: '#191f2c',
    foreground: '#f0f3f9',
    mutedForeground: '#94a0b2',
    primary: '#848efa',
    primaryForeground: '#0c101c',
    border: '#283040',
    success: '#4ed684',
    warning: '#fabe3c',
    destructive: '#f67474',
  },
} as const;

export type ResolvedTheme = keyof typeof palette;

/** 8-point spacing scale used by layout code that needs numbers. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  '3xl': 48,
} as const;

export const radius = {
  md: 10,
  lg: 12,
  xl: 16,
  '2xl': 20,
  '3xl': 26,
  full: 999,
} as const;

/** Minimum touch target for Android accessibility. */
export const TOUCH_TARGET = 48;
