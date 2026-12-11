import { NextResponse } from 'next/server';
import { NO_STORE, playgroundRead } from '@/lib/api/playground';
import { ApiFailure, routeParam, type RouteContext } from '@/lib/api/v1/http';
import { storyPageIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

/** GET /api/playground/questions/{qid}/stories?option=&layer=same|near&cursor= — a further page of one layer. */
export const GET = playgroundRead(async (viewer, req, ctx: RouteContext<'qid'>) => {
  const params = new URL(req.url).searchParams;
  const layer = params.get('layer');
  if (layer !== 'same' && layer !== 'near') throw new ApiFailure('invalid_request', 'layer is same or near.');
  const cursor = Number(params.get('cursor') ?? '0');
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > 500) throw new ApiFailure('invalid_request', 'Bad cursor.');
  const body = await storyPageIn(serverCtx(), playgroundStore(), viewer?.id ?? null, await routeParam(ctx, 'qid'), params.get('option') ?? '', layer, cursor);
  return NextResponse.json(body, { headers: NO_STORE });
});
