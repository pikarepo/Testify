import { palette } from '@/theme/tokens';

/** Raw palette for props that cannot take `className` (icons, ripple). Static light palette: reactive scheme hooks caused render loops on Android. */
export function useThemeColors() {
  return palette.light;
}
