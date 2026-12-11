import { NextResponse } from 'next/server';
import { z } from 'zod';
import { NO_STORE, playgroundRead, playgroundUser } from '@/lib/api/playground';
import { jsonBody, parse, routeParam, type RouteContext } from '@/lib/api/v1/http';
import { CardIdParam } from '@/lib/api/v1/schemas';
import { cardLineIn, deleteCardLinkIn, putCardLinkIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

const Link = z.object({ questionId: z.string().max(40), optionId: z.string().max(40).nullable() });

/** GET /api/playground/card-links/{cardId} — the question a card was written from, as the card page's line may show it. */
export const GET = playgroundRead(async (viewer, _req, ctx: RouteContext<'cardId'>) => {
  const id = parse(CardIdParam, await routeParam(ctx, 'cardId'));
  return NextResponse.json(await cardLineIn(serverCtx(), playgroundStore(), viewer?.id ?? null, id), { headers: NO_STORE });
});

/** PUT /api/playground/card-links/{cardId} — its author links a card to the question (and option) it was written from. */
export const PUT = playgroundUser(async (user, req, ctx: RouteContext<'cardId'>) => {
  const id = parse(CardIdParam, await routeParam(ctx, 'cardId'));
  const body = parse(Link, await jsonBody(req));
  const server = serverCtx();
  await server.limits.spend(user.id, 'playgroundAnswer');
  await putCardLinkIn(server, playgroundStore(), user.id, id, body.questionId, body.optionId);
  return new NextResponse(null, { status: 204, headers: NO_STORE });
});

/** DELETE /api/playground/card-links/{cardId} — 從這一題拿掉 (its author). */
export const DELETE = playgroundUser(async (user, _req, ctx: RouteContext<'cardId'>) => {
  const id = parse(CardIdParam, await routeParam(ctx, 'cardId'));
  const server = serverCtx();
  await server.limits.spend(user.id, 'playgroundAnswer');
  await deleteCardLinkIn(server, playgroundStore(), user.id, id);
  return new NextResponse(null, { status: 204, headers: NO_STORE });
});
