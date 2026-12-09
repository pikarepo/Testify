import { useColorScheme } from 'nativewind';
import { palette } from '@/theme/tokens';

/** Raw palette for props that cannot take `className` (icons, tabs, ripple). */
export function useThemeColors() {
  const { colorScheme } = useColorScheme();
  return palette[colorScheme === 'dark' ? 'dark' : 'light'];
}
