import { useEffect, useRef } from 'react';

/**
 * Keeps NativeWind in light mode. Forcing Appearance/color-scheme changes
 * from here caused a render loop on Android (tab bar crash). The app uses
 * the light palette; do not drive Appearance from React state.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const applied = useRef(false);

  useEffect(() => {
    if (applied.current) return;
    applied.current = true;
    // Set once only. No Appearance.setColorScheme call: that notifies every
    // color-scheme consumer and re-enters the tab layout.
    void import('nativewind').then((nw) => {
      try {
        nw.colorScheme.set('light');
      } catch {
        // NativeWind not ready yet; light is the default anyway.
      }
    });
  }, []);

  return children;
}
