import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { crawlerGuard, isAiCrawlerUserAgent, ROBOTS_NO_AI_HEADER } from '../crawler-guard';

describe('crawlerGuard', () => {
  it('detects known AI crawler user agents', () => {
    expect(
      isAiCrawlerUserAgent('Mozilla/5.0 (compatible; GPTBot/1.0; +https://openai.com/gptbot)'),
    ).toBe(true);
    expect(isAiCrawlerUserAgent('ClaudeBot/1.0')).toBe(true);
    expect(isAiCrawlerUserAgent('PerplexityBot/1.0')).toBe(true);
    expect(isAiCrawlerUserAgent('CCBot/2.0')).toBe(true);
    expect(isAiCrawlerUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36')).toBe(false);
    expect(isAiCrawlerUserAgent(undefined)).toBe(false);
  });

  it('blocks AI crawlers with 403 and sets X-Robots-Tag on all responses', async () => {
    const app = new Hono();
    app.use('*', crawlerGuard());
    app.get('/api/test', (c) => c.json({ ok: true }));

    const blocked = await app.request('/api/test', {
      headers: { 'User-Agent': 'GPTBot/1.0' },
    });
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('X-Robots-Tag')).toBe(ROBOTS_NO_AI_HEADER);

    const allowed = await app.request('/api/test', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('X-Robots-Tag')).toBe(ROBOTS_NO_AI_HEADER);
  });
});
