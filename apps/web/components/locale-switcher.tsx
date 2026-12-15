'use client';

import { useRouter } from 'next/navigation';
import { useLocale } from '@/components/locale-provider';
import { LOCALE_COOKIE, LOCALES, localeLabel } from '@/lib/i18n-config';

/** Persists the choice in a cookie; the root layout then updates lang/dir. */
export function LocaleSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, t } = useLocale();
  const router = useRouter();

  function changeLocale(value: string) {
    if (!LOCALES.some((item) => item === value)) return;
    // biome-ignore lint/suspicious/noDocumentCookie: locale preference only, no sensitive data
    document.cookie = `${LOCALE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = value === 'ur' ? 'ur' : 'en';
    document.documentElement.dir = value === 'ur' ? 'rtl' : 'ltr';
    router.refresh();
  }

  return (
    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      {!compact && <span>{t('common.language')}</span>}
      <select
        aria-label={t('common.language')}
        value={locale}
        onChange={(event) => changeLocale(event.target.value)}
        className="rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground"
      >
        {LOCALES.map((item) => (
          <option key={item} value={item}>
            {localeLabel(item)}
          </option>
        ))}
      </select>
    </label>
  );
}
