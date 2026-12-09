import { type NextRequest, NextResponse } from 'next/server';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from '@/lib/i18n-config';

/**
 * Choose the first-visit locale from the browser's Accept-Language header.
 * The explicit choice made in LocaleSwitcher (cookie) always wins.
 */
export function proxy(request: NextRequest): NextResponse {
  const response = NextResponse.next();
  if (request.cookies.has(LOCALE_COOKIE)) return response;

  const header = request.headers.get('accept-language') ?? '';
  const preferred = header
    .split(',')
    .map((part) => part.trim().split(';')[0]?.toLowerCase() ?? '')
    .find((code) => code === 'ur' || code.startsWith('ur-'));

  response.cookies.set({
    name: LOCALE_COOKIE,
    value: isLocale(preferred) ? preferred : DEFAULT_LOCALE,
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|gif|webp|svg)$).*)',
  ],
};
