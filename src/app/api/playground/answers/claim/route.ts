import { NextResponse } from 'next/server';
import { z } from 'zod';
import { NO_STORE, playgroundUser } from '@/lib/api/playground';
import { jsonBody, parse } from '@/lib/api/v1/http';
import { CLAIM_MAX, claimIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

const Claim = z.object({
  answers: z
    .array(z.object({ questionId: z.string().max(40), optionId: z.string().max(40).nullable(), at: z.string().max(40) }))
    .max(CLAIM_MAX),
});

/**
 * POST /api/playground/answers/claim — the answers a device kept before its reader signed in, joined to their
 * account (journey §5): only questions the account hasn't answered, from the last 30 days. `{ joined }`.
 */
export const POST = playgroundUser(async (user, req) => {
  const body = parse(Claim, await jsonBody(req));
  const server = serverCtx();
  await server.limits.spend(user.id, 'playgroundAnswer');
  return NextResponse.json({ joined: await claimIn(server, playgroundStore(), user.id, body.answers) }, { headers: NO_STORE });
});
