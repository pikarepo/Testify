import type { ThemeAdapter } from './theme-adapter.interface';
import { createWebThemeAdapter } from './theme-adapter.web';

let active: ThemeAdapter = createWebThemeAdapter();

/** Replace theme persistence/application for native or test environments. */
export function configureThemeAdapter(adapter: ThemeAdapter): void {
  active = adapter;
}

/** Stable facade used by hooks and host applications. */
export const themeAdapter: ThemeAdapter = {
  getSnapshot: () => active.getSnapshot(),
  getServerSnapshot: () => active.getServerSnapshot(),
  setMode: (mode) => active.setMode(mode),
  apply: () => active.apply(),
  subscribe: (listener) => active.subscribe(listener),
};
