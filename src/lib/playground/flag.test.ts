import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import { indexable } from '@/lib/seo';
import { PLAYGROUND_ROBOTS, playgroundHeaders, playgroundOn } from './flag';

// The playground runs only where NEXT_PUBLIC_PLAYGROUND=1, and there no search engine may list anything: every
// response says noindex (next.config.ts), robots.txt turns every crawler away even if Vercel calls the deployment
// production, and the pages' meta says it too (the root layout). Everywhere else nothing changes.
describe('the playground switch', () => {
  it('is on only for exactly "1"', () => {
    expect(playgroundOn({ NEXT_PUBLIC_PLAYGROUND: '1' })).toBe(true);
    for (const v of [undefined, '', '0', 'true', 'yes']) expect(playgroundOn({ NEXT_PUBLIC_PLAYGROUND: v })).toBe(false);
  });

  it('adds X-Robots-Tag: noindex, nofollow to every response there, and nothing elsewhere', () => {
    expect(playgroundHeaders({ NEXT_PUBLIC_PLAYGROUND: '1' })).toEqual([{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]);
    expect(PLAYGROUND_ROBOTS).toBe('noindex, nofollow');
    expect(playgroundHeaders({})).toEqual([]);
  });

  it('keeps search engines out of the playground even on a production deployment', () => {
    expect(indexable({ VERCEL_ENV: 'production' })).toBe(true);
    expect(indexable({ VERCEL_ENV: 'production', NEXT_PUBLIC_PLAYGROUND: '1' })).toBe(false);
    expect(indexable({ VERCEL_ENV: 'preview' })).toBe(false);
  });

  it('robots.txt disallows everything on the playground', () => {
    const before = { ...process.env };
    try {
      process.env.VERCEL_ENV = 'production';
      process.env.NEXT_PUBLIC_PLAYGROUND = '1';
      expect(robots().rules).toEqual({ userAgent: '*', disallow: '/' });
      delete process.env.NEXT_PUBLIC_PLAYGROUND;
      expect(robots().rules).not.toEqual({ userAgent: '*', disallow: '/' });
    } finally {
      process.env = before;
    }
  });
});
