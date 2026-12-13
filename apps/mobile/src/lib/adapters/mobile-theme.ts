import type { StorageAdapter, ThemeAdapter } from 'app-frontend';
import { createNativeThemeAdapter } from 'app-frontend';
import { colorScheme } from 'nativewind';
import { Appearance } from 'react-native';

/**
 * Native theme adapter. The rules live in `app-frontend`; this file only binds
 * React Native and NativeWind to the shared adapter.
 */
export function createMobileThemeAdapter(storage: StorageAdapter): ThemeAdapter {
  return createNativeThemeAdapter(storage, {
    getColorScheme: () => {
      const scheme = Appearance.getColorScheme();
      if (scheme === 'dark') return 'dark';
      if (scheme === 'light') return 'light';
      return null;
    },
    setColorScheme: (scheme) => colorScheme.set(scheme),
    addChangeListener: (listener) => Appearance.addChangeListener(listener),
  });
}
