import { NextResponse } from 'next/server';
import { crossOriginCookieWrite } from '@/lib/api/sameOrigin';
import { getCurrentUser } from '@/lib/auth';
import { playgroundOn } from '@/lib/playground/flag';
import { DELETION_GRACE_DAYS } from '@/lib/account/constants';
import { holdAnonymousCardsIn, releaseHeldCardsIn, scheduleAccountDeletionIn } from '@/server/app/account';
import { serverCtx } from '@/server/ctx';
import type { AccountDeletion } from '@/server/ports/repos/account';

function unauthorized() {
  return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
}

function body(deletion: AccountDeletion | null) {
  return {
    deletion: deletion
      ? { requestedAt: deletion.requestedAt.toISOString(), purgeAfter: deletion.purgeAfter.toISOString() }
      : null,
  };
}

/** Whether the signed-in account is scheduled for deletion (drives the undo banner). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  return NextResponse.json(body(await serverCtx().data.account.getDeletion(user.id)));
}

/**
 * Schedule deletion, hold its published anonymous cards in its trash
 * (holdAnonymousCards; cancelling brings them back), and revoke the account's sessions (revokeSessions): no
 * device can renew its sign-in, so every one — this one too — is signed out
 * within the hour its current ID token has left. Until then writes and these
 * account routes refuse it at once, reads within REVOCATION_CACHE_MS, and
 * Firestore (which a device can reach directly) not before it expires.
 * Signing back in within the grace period can still cancel. An account that
 * signs in with Apple has revoked its Apple token just before, from the
 * client (lib/auth/firebase/appleToken.ts, the iOS app's
 * AppleTokenRevocation): that takes a session this revokes.
 */
export async function POST(req: Request) {
  // A write with the session cookie from another origin (a same-site subdomain too) is never the caller's own page.
  if (crossOriginCookieWrite(req)) return NextResponse.json({ error: 'This request did not come from the site' }, { status: 403 });
  // The playground (docs/playground/database.md) shares production's sign-in: scheduling here would revoke the
  // account's sessions in the apps too, and no purge runs on its database. Accounts are deleted on resonance.channel.
  if (playgroundOn()) return NextResponse.json({ error: 'Delete your account on resonance.channel' }, { status: 403 });

  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const ctx = serverCtx();
  const deletion = await scheduleAccountDeletionIn(ctx, user.id, DELETION_GRACE_DAYS);
  // Its anonymous cards go out of sight now, not beside the profile at the purge (holdAnonymousCards).
  const stale = await holdAnonymousCardsIn(ctx, user.id);
  await ctx.identity.revokeSessions(user.id);
  if (stale.length) ctx.later.later(() => ctx.pages.revalidate(stale), 'account/deletion');
  return NextResponse.json(body(deletion));
}

/** Cancel a scheduled deletion. */
export async function DELETE(req: Request) {
  // A write with the session cookie from another origin (a same-site subdomain too) is never the caller's own page.
  if (crossOriginCookieWrite(req)) return NextResponse.json({ error: 'This request did not come from the site' }, { status: 403 });

  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const ctx = serverCtx();
  await ctx.data.account.deleteDeletion(user.id);
  const stale = await releaseHeldCardsIn(ctx, user.id);
  if (stale.length) ctx.later.later(() => ctx.pages.revalidate(stale), 'account/deletion');
  return NextResponse.json(body(null));
}
