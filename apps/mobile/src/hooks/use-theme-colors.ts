import { useTheme } from 'app-frontend';
import { palette } from '@/theme/tokens';

/** Raw palette for props that cannot take `className` (icons, ripple). */
export function useThemeColors() {
  const { resolved } = useTheme();
  return palette[resolved];
}
