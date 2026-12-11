/**
 * The playground's switch (docs/playground/journey.md §1): the question-first experiment runs only on the deployment
 * that sets `NEXT_PUBLIC_PLAYGROUND=1` (https://playground.resonance.channel, the `playground` branch's preview, for
 * the team and friends). Everywhere else — production, other previews, a local build without it — every page and
 * route of it answers 404 and no entry to it shows, so merging the branch would change nothing by itself.
 *
 * `NEXT_PUBLIC_*` is inlined into the client bundle at build time, so the browser and the server read the same value.
 */
export function playgroundOn(env?: Record<string, string | undefined>): boolean {
  // Read literally when no env is given: Next inlines only a written-out `process.env.NEXT_PUBLIC_…` into the browser's
  // bundle, never one read through a variable.
  return (env ? env.NEXT_PUBLIC_PLAYGROUND : process.env.NEXT_PUBLIC_PLAYGROUND) === '1';
}

/** What the playground tells every crawler, on every response (next.config.ts) and every page (the root layout). */
export const PLAYGROUND_ROBOTS = 'noindex, nofollow';

/** The playground's extra response headers: none where it is off. */
export function playgroundHeaders(env?: Record<string, string | undefined>): { key: string; value: string }[] {
  return playgroundOn(env) ? [{ key: 'X-Robots-Tag', value: PLAYGROUND_ROBOTS }] : [];
}
