import { NextResponse } from 'next/server';
import { NO_STORE, playgroundRead } from '@/lib/api/playground';
import { questionListIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

/** GET /api/playground/questions — every question, with the viewer's own answer to each (signed in). */
export const GET = playgroundRead(async (viewer) =>
  NextResponse.json(await questionListIn(serverCtx(), playgroundStore(), viewer?.id ?? null), { headers: NO_STORE }),
);
