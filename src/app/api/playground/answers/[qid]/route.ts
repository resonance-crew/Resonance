import { NextResponse } from 'next/server';
import { z } from 'zod';
import { NO_STORE, playgroundUser } from '@/lib/api/playground';
import { jsonBody, parse, routeParam, type RouteContext } from '@/lib/api/v1/http';
import { answerIn, setShareIn, withdrawIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

const Answer = z.object({
  optionId: z.string().max(40).nullable(),
  source: z.enum(['home', 'signup', 'share', 'questions']).default('questions'),
});
const Share = z.object({ shareStories: z.boolean() });

/** PUT /api/playground/answers/{qid} — answer (`optionId`) or skip (`null`); answers the viewer's own answer as stored. */
export const PUT = playgroundUser(async (user, req, ctx: RouteContext<'qid'>) => {
  const qid = await routeParam(ctx, 'qid');
  const body = parse(Answer, await jsonBody(req));
  const server = serverCtx();
  await server.limits.spend(user.id, 'playgroundAnswer');
  return NextResponse.json(await answerIn(server, playgroundStore(), user.id, qid, body.optionId, body.source), { headers: NO_STORE });
});

/** PATCH /api/playground/answers/{qid} — 「把我的故事也放在這裡」 on or off (only for an answer with an option: 409 else). */
export const PATCH = playgroundUser(async (user, req, ctx: RouteContext<'qid'>) => {
  const qid = await routeParam(ctx, 'qid');
  const body = parse(Share, await jsonBody(req));
  const server = serverCtx();
  await server.limits.spend(user.id, 'playgroundAnswer');
  await setShareIn(server, playgroundStore(), user.id, qid, body.shareStories);
  return new NextResponse(null, { status: 204, headers: NO_STORE });
});

/** DELETE /api/playground/answers/{qid} — take the answer back, its history with it. */
export const DELETE = playgroundUser(async (user, _req, ctx: RouteContext<'qid'>) => {
  const qid = await routeParam(ctx, 'qid');
  const server = serverCtx();
  await server.limits.spend(user.id, 'playgroundAnswer');
  await withdrawIn(server, playgroundStore(), user.id, qid);
  return new NextResponse(null, { status: 204, headers: NO_STORE });
});
