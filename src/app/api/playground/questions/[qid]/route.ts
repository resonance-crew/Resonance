import { NextResponse } from 'next/server';
import { NO_STORE, playgroundRead } from '@/lib/api/playground';
import { routeParam, type RouteContext } from '@/lib/api/v1/http';
import { questionResultsIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

/**
 * GET /api/playground/questions/{qid} — what may be said of how people answered (no shares under 10 answers, 「少數」
 * under 3, steps of 5 % under 50, never a total beside them), how many skipped, the viewer's own answer, and each
 * option's first stories in both layers (src/server/app/playground.ts).
 */
export const GET = playgroundRead(async (viewer, _req, ctx: RouteContext<'qid'>) =>
  NextResponse.json(await questionResultsIn(serverCtx(), playgroundStore(), viewer?.id ?? null, await routeParam(ctx, 'qid')), { headers: NO_STORE }),
);
