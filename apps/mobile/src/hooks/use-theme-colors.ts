import { useTheme } from 'app-frontend';
import { palette } from '@/theme/tokens';

/** Raw palette for props that cannot take `className` (icons, tabs, ripple). */
export function useThemeColors() {
  const { resolved } = useTheme();
  return palette[resolved === 'dark' ? 'dark' : 'light'];
}
