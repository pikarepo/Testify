/**
 * No-op on purpose. Driving NativeWind/Appearance from React state caused a
 * render loop on Android when the tab navigator mounted. The app uses the
 * light palette from `@/theme/tokens`; do not reintroduce scheme hooks here.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return children;
}
