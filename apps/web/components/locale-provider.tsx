"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import {
  localeDirection,
  localeHtmlLang,
  type Dictionary,
  type Locale,
} from "@/lib/i18n-config";

type LocaleContextValue = {
  locale: Locale;
  dir: "ltr" | "rtl";
  /** Translate a dotted dictionary key; falls back to English, then the key. */
  t: (key: string) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({
  locale,
  dictionary,
  children,
}: {
  locale: Locale;
  dictionary: Dictionary;
  children: React.ReactNode;
}) {
  const dir = localeDirection(locale);

  useEffect(() => {
    document.documentElement.lang = localeHtmlLang(locale);
    document.documentElement.dir = dir;
  }, [dir, locale]);

  const value = useMemo<LocaleContextValue>(() => {
    const t = (key: string) => dictionary[key] ?? key;
    return { locale, dir, t };
  }, [dictionary, dir, locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("useLocale must be used inside LocaleProvider");
  return context;
}

/** Convenience hook for components that only need the translate function. */
export function useT(): (key: string) => string {
  return useLocale().t;
}
