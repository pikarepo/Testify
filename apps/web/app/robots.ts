import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Everything behind Google sign-in, plus the API proxy, stays out of the index.
      disallow: [
        '/api/',
        '/admin',
        '/dashboard',
        '/practice',
        '/test',
        '/questions',
        '/topics',
        '/results',
        '/settings',
      ],
    },
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
