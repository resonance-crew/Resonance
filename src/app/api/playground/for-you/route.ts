import { NextResponse } from 'next/server';
import { NO_STORE, playgroundUser } from '@/lib/api/playground';
import { forYouIn } from '@/server/app/playground';
import { serverCtx } from '@/server/ctx';
import { playgroundStore } from '@/server/infra/firestore/playground';

export const dynamic = 'force-dynamic';

/** GET /api/playground/for-you — 給你的故事: up to 8 public cards near the options the viewer chose (journey §8). */
export const GET = playgroundUser(async (user) => NextResponse.json(await forYouIn(serverCtx(), playgroundStore(), user.id), { headers: NO_STORE }));
