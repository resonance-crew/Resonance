import { getCurrentUser } from '@/lib/auth';
import type { AuthUser } from '@/lib/auth/types';
import { ApiFailure, apiError, withUser } from '@/lib/api/v1/http';
import { playgroundOn } from '@/lib/playground/flag';

/**
 * The playground's routes (/api/playground/*, docs/playground/journey.md §13): not /api/v1 — the experiment is the
 * web's alone, so nothing here reaches the OpenAPI contract or the apps. Every route answers 404 where the
 * playground is off (NEXT_PUBLIC_PLAYGROUND ≠ 1), before anything else is read. Errors take the v1 body.
 */

const off = () => apiError('not_found', 'Not here.');

/** A route for a signed-in person (writes): the v1 wrapper — a live revocation check, a cross-site cookie write refused. */
export function playgroundUser<A extends unknown[]>(handler: (user: AuthUser, req: Request, ...rest: A) => Promise<Response>) {
  const wrapped = withUser(handler);
  return async (req: Request, ...rest: A): Promise<Response> => (playgroundOn() ? wrapped(req, ...rest) : off());
}

/**
 * A read for anyone: the viewer when one is signed in (this instance's recent answer on revocation is enough for a
 * read), else null — and null when the identity service can't be asked, so a read still answers as for anyone.
 */
export function playgroundRead<A extends unknown[]>(handler: (viewer: AuthUser | null, req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A): Promise<Response> => {
    if (!playgroundOn()) return off();
    let viewer: AuthUser | null = null;
    try {
      viewer = await getCurrentUser({ revocation: 'cached' });
    } catch (e) {
      console.error('[api/playground] auth', e);
    }
    try {
      return await handler(viewer, req, ...rest);
    } catch (e) {
      if (e instanceof ApiFailure) return apiError(e.code, e.message, e.issues, e.status);
      console.error('[api/playground]', e);
      return apiError('internal', 'Something went wrong.');
    }
  };
}

/** Answers that differ per viewer and change with every answer: never kept by any cache. */
export const NO_STORE = { 'Cache-Control': 'no-store' } as const;
