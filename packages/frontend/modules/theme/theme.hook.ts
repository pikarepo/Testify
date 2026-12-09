import { useCallback, useEffect, useMemo, useState } from 'react';
import { type ThemeMode, type ThemeSnapshot, themeAdapter } from '../../adapters/theme';

export function useTheme() {
  const [snapshot, setSnapshot] = useState<ThemeSnapshot>(() => themeAdapter.getServerSnapshot());

  useEffect(() => {
    const sync = () => setSnapshot(themeAdapter.getSnapshot());
    sync();
    return themeAdapter.subscribe(sync);
  }, []);

  const setMode = useCallback((mode: ThemeMode) => {
    setSnapshot(themeAdapter.setMode(mode));
  }, []);

  // Stable identity: consumers render this object in dependency arrays and
  // pass it down, so a fresh object per render would defeat memoization.
  return useMemo(
    () => ({
      ...snapshot,
      setMode,
    }),
    [snapshot, setMode],
  );
}
