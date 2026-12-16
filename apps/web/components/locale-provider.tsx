'use client';

import { createContext, useContext, useMemo } from 'react';
import type { Dictionary } from '@/lib/i18n-config';

type LocaleContextValue = {
  /** Translate a dotted dictionary key; falls back to the key. */
  t: (key: string) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({
  dictionary,
  children,
}: {
  dictionary: Dictionary;
  children: React.ReactNode;
}) {
  const value = useMemo<LocaleContextValue>(() => {
    const t = (key: string) => dictionary[key] ?? key;
    return { t };
  }, [dictionary]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** Convenience hook for components that need the translate function. */
export function useT(): (key: string) => string {
  const context = useContext(LocaleContext);
  if (!context) throw new Error('useT must be used inside LocaleProvider');
  return context.t;
}
