import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../core/http/app-env';

const AI_CRAWLER_PATTERNS = [
  /GPTBot/i,
  /OAI-SearchBot/i,
  /ChatGPT-User/i,
  /ClaudeBot/i,
  /Claude-Web/i,
  /anthropic-ai/i,
  /Google-Extended/i,
  /CCBot/i,
  /Bytespider/i,
  /PerplexityBot/i,
  /Amazonbot/i,
  /Meta-ExternalAgent/i,
  /FacebookBot/i,
  /Applebot-Extended/i,
  /cohere-ai/i,
  /Diffbot/i,
  /Omgilibot/i,
  /YouBot/i,
];

export const ROBOTS_NO_AI_HEADER = 'noindex, nofollow, noarchive, noai, noimageai';

export function isAiCrawlerUserAgent(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return AI_CRAWLER_PATTERNS.some((pattern) => pattern.test(userAgent));
}

/**
 * Sets `X-Robots-Tag` to opt out of indexing and AI training, and rejects
 * requests whose User-Agent identifies a known AI crawler or scraper.
 */
export function crawlerGuard() {
  return createMiddleware<AppEnv>(async (c, next) => {
    c.header('X-Robots-Tag', ROBOTS_NO_AI_HEADER);

    if (isAiCrawlerUserAgent(c.req.header('User-Agent'))) {
      return c.json(
        {
          success: false,
          error: {
            code: 'CRAWLER_BLOCKED',
            message: 'Automated AI crawlers are not permitted on this API.',
          },
        },
        403,
      );
    }

    await next();
  });
}
