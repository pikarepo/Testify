import type { Metadata } from 'next';

/**
 * Public origin used for canonical URLs, social cards and the sitemap.
 *
 * Set NEXT_PUBLIC_SITE_URL to your production domain (for example
 * https://go-quiz.example.com). On Vercel, VERCEL_URL is used automatically.
 * The localhost fallback is only for local development.
 */
function siteOrigin(): URL {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const vercel = process.env.VERCEL_URL?.trim();
  let candidate = 'http://localhost:3000';
  if (configured) {
    candidate = configured;
  } else if (vercel) {
    candidate = `https://${vercel}`;
  }

  try {
    return new URL(candidate);
  } catch {
    return new URL('http://localhost:3000');
  }
}

export const siteUrl = siteOrigin();
export const siteName = 'go-quiz';
export const siteDescription =
  'Practice MCQs, take timed graded tests, and review topic-wise feedback in one calm study workspace.';

/** Resolve a site-relative path to an absolute URL for sitemaps and structured data. */
export function absoluteUrl(path = '/'): string {
  return new URL(path, siteUrl).toString();
}

/** Shared metadata for pages that are meant to be discovered by search engines. */
export function publicPageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const socialTitle = `${title} · ${siteName}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName,
      title: socialTitle,
      description,
      url: path,
      locale: 'en_US',
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description,
    },
    robots: { index: true, follow: true },
  };
}

/** Signed-in pages should not appear in search results. */
export const noIndex: Metadata['robots'] = { index: false, follow: true };
