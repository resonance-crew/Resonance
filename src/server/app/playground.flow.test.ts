import { beforeEach, describe, expect, it } from 'vitest';
import anchorsJson from '@/lib/playground/anchors.json';
import { anchorKey, decodeVector, type AnchorFile } from '@/lib/playground/anchorCodec';
import { memoryCtx } from '@/server/infra/memory/ctx';
import { memoryPlaygroundStore } from '@/server/infra/memory/playground';
import { memoryVectors } from '@/server/infra/memory/vectors';
import type { VectorRecord } from '@/server/ports/vectors';
import { answerIn, cardLineIn, forgetNearMemo, forYouIn, putCardLinkIn, questionResultsIn, setShareIn } from './playground';

// Flow test (2026-12-12, emulator run of docs/playground/journey.md §6 「封鎖照正式版：讀者和作者之間任何一方封鎖了對方，
// 這張具名卡就不出現」), with Carol blocking Alice on the emulator:
// - 「跟你一樣的人」 drops Carol's named cards for Alice (sameCards asks hasBlocked(author, viewer)), but the very next
//   layer, 「跟這個選項有關的故事」, and /questions' 給你的故事 still list the same named cards under Carol's name
//   (forViewer only asks the viewer's own blocks). Alice, who knows Carol shared under the option, sees Carol's card
//   under one heading and missing from the other — which tells her Carol blocked her.
// - GET /api/playground/card-links/{cardId} answers the card's question to a reader its author blocked (cardLineIn
//   checks only the reader's own blocks), though the line is for named cards with "a block either way".

const ANCHORS = anchorsJson as AnchorFile;

function partsLike(cardId: string, authorId: string, questionId: string, optionId: string): VectorRecord[] {
  const entry = ANCHORS.entries[anchorKey(questionId, optionId)];
  const base = { cardId, authorId, visibility: 'public' as const, part: 0, embedModel: ANCHORS.model, insightScore: 0.5, coreInsight: '', situation: '', lifeDomain: '', span: '' };
  return [
    { ...base, channel: 'insight', vector: decodeVector(entry.insight) },
    { ...base, channel: 'situation', vector: decodeVector(entry.situation) },
  ];
}

const card = (authorId: string, extra: Record<string, unknown> = {}) => ({
  authorId,
  thoughtCore: 'What stayed with me after a long year',
  story: 'What someone wrote, long enough to be a story for strangers to read.',
  tags: ['自我探索'],
  visibility: 'public',
  anonymous: false,
  publishedAt: new Date('2026-12-01T00:00:00Z'),
  ...extra,
});

/** Carol writes near 「一直有，正在往那裡努力」, once named and once anonymously; others spread the pool. Carol blocked Alice. */
function world() {
  const vectors: VectorRecord[] = [...partsLike('carolNear', 'carol', 'dream', 'working'), ...partsLike('carolAnon', 'carol', 'dream', 'working')];
  const others = [
    ['idol', 'close'],
    ['idol', 'maker'],
    ['lost-time', 'work'],
    ['lost-time', 'people'],
    ['changed-mind', 'setback'],
    ['hard-choice', 'myself'],
    ['major', 'unrelated'],
    ['major', 'studying'],
  ] as const;
  others.forEach(([q, o], i) => vectors.push(...partsLike(`erin${i}`, `erin${i}`, q, o)));
  const ctx = memoryCtx({ vectors: memoryVectors(vectors) });
  ctx.state.seed('users', {
    alice: { handle: 'alice', handleLower: 'alice', initials: 'AL', accentColor: 'x' },
    carol: { handle: 'carol', handleLower: 'carol', initials: 'CA', accentColor: 'z' },
  });
  const cards: Record<string, Record<string, unknown>> = { carolNear: card('carol'), carolAnon: card('carol', { anonymous: true }) };
  others.forEach((_, i) => (cards[`erin${i}`] = card(`erin${i}`)));
  ctx.state.seed('cards', cards);
  ctx.state.put('users/carol/blocks', 'alice', { blockedUid: 'alice' });
  return { ctx, store: memoryPlaygroundStore(ctx.state) };
}

const ids = (cards: { id: string }[]) => cards.map((c) => c.id);

beforeEach(() => forgetNearMemo());

describe('an author who blocked the reader', () => {
  it("keeps their named card out of every list on the question page, not only 「跟你一樣的人」", async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'carol', 'dream', 'working', 'questions');
    await setShareIn(ctx, store, 'carol', 'dream', true);
    await answerIn(ctx, store, 'alice', 'dream', 'working', 'questions');
    const working = (await questionResultsIn(ctx, store, 'alice', 'dream')).options.find((o) => o.optionId === 'working')!;
    expect(ids(working.same.cards)).not.toContain('carolNear');
    // The anonymous one stays (a block never hides an anonymous card) …
    expect(ids(working.near.cards)).toContain('carolAnon');
    // … but the named one must not stand one heading lower, under Carol's name.
    expect(ids(working.near.cards)).not.toContain('carolNear');
  });

  it('keeps their named card out of 給你的故事', async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'alice', 'dream', 'working', 'questions');
    expect(ids((await forYouIn(ctx, store, 'alice')).cards)).not.toContain('carolNear');
  });

  it("doesn't answer their card's question line to the reader they blocked", async () => {
    const { ctx, store } = world();
    await putCardLinkIn(ctx, store, 'carol', 'carolNear', 'dream', 'working');
    expect(await cardLineIn(ctx, store, 'alice', 'carolNear')).toEqual({ questionId: null });
  });
});
