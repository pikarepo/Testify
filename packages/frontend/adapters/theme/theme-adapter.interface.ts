export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface ThemeSnapshot {
  mode: ThemeMode;
  resolved: ResolvedTheme;
}

export interface ThemeAdapter {
  getSnapshot(): ThemeSnapshot;
  getServerSnapshot(): ThemeSnapshot;
  setMode(mode: ThemeMode): ThemeSnapshot;
  apply(): void;
  subscribe(listener: () => void): () => void;
}
