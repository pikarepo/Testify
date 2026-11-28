import { useCallback, useEffect, useState } from 'react';
import {
  themeAdapter,
  type ThemeMode,
  type ThemeSnapshot,
} from '../../adapters/theme';

export function useTheme() {
  const [snapshot, setSnapshot] = useState<ThemeSnapshot>(() =>
    themeAdapter.getServerSnapshot(),
  );

  useEffect(() => {
    setSnapshot(themeAdapter.getSnapshot());
    return themeAdapter.subscribe(() => {
      setSnapshot(themeAdapter.getSnapshot());
    });
  }, []);

  const setMode = useCallback((mode: ThemeMode) => {
    setSnapshot(themeAdapter.setMode(mode));
  }, []);

  return {
    ...snapshot,
    setMode,
  };
}
