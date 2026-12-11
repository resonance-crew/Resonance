import { beforeEach, describe, expect, it } from 'vitest';
import { ApiFailure } from '@/lib/api/v1/http';
import anchorsJson from '@/lib/playground/anchors.json';
import { anchorKey, decodeVector, type AnchorFile } from '@/lib/playground/anchorCodec';
import { memoryCtx, type MemoryCtx } from '@/server/infra/memory/ctx';
import { memoryPlaygroundStore } from '@/server/infra/memory/playground';
import { memoryVectors } from '@/server/infra/memory/vectors';
import type { PlaygroundStore } from '@/server/ports/playground';
import type { VectorRecord } from '@/server/ports/vectors';
import {
  OVERWRITE_MS,
  answerIn,
  cardLineIn,
  claimIn,
  deleteCardLinkIn,
  forYouIn,
  forgetNearMemo,
  putCardLinkIn,
  questionListIn,
  questionResultsIn,
  setShareIn,
  storyPageIn,
  withdrawIn,
} from './playground';

// The playground's flow as services on memoryCtx (no database): answering, skipping, changing and taking back an
// answer; the counts' thresholds; a signed-out reader; and the two layers of stories — 「跟你一樣的人」 never showing an
// anonymous card nor anyone across a block, 「跟這個選項有關的故事」 found by the option's anchor vector.

const ANCHORS = anchorsJson as AnchorFile;
const at = (iso: string) => new Date(iso);

/** A card's parts with exactly an option's anchor vectors: it stands nearest that option. */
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
  publishedAt: at('2026-12-01T00:00:00Z'),
  ...extra,
});

interface World {
  ctx: MemoryCtx;
  store: PlaygroundStore;
}

/**
 * Bob writes near 「一直有，正在往那裡努力」 under his name and once anonymously; Carol near 「最近開始懷疑原本的夢想」;
 * Erin's cards stand near the other questions' options (the pool's spread). Dave blocked Bob.
 */
function world(extra: VectorRecord[] = []): World {
  const vectors: VectorRecord[] = [
    ...partsLike('bobNear', 'bob', 'dream', 'working'),
    ...partsLike('bobAnon', 'bob', 'dream', 'working'),
    ...partsLike('carolDoubt', 'carol', 'dream', 'doubting'),
    ...extra,
  ];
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
    bob: { handle: 'bob', handleLower: 'bob', initials: 'BO', accentColor: 'y' },
    carol: { handle: 'carol', handleLower: 'carol', initials: 'CA', accentColor: 'z' },
    dave: { handle: 'dave', handleLower: 'dave', initials: 'DA', accentColor: 'w' },
  });
  const cards: Record<string, Record<string, unknown>> = {
    bobNear: card('bob', { publishedAt: at('2026-12-02T00:00:00Z') }),
    bobAnon: card('bob', { anonymous: true }),
    bobPrivate: card('bob', { visibility: 'private' }),
    carolDoubt: card('carol'),
    aliceOwn: card('alice'),
  };
  others.forEach((_, i) => (cards[`erin${i}`] = card(`erin${i}`)));
  ctx.state.seed('cards', cards);
  ctx.state.put('users/dave/blocks', 'bob', { blockedUid: 'bob' });
  return { ctx, store: memoryPlaygroundStore(ctx.state) };
}

const ids = (cards: { id: string }[]) => cards.map((c) => c.id);
const optionOfBody = (body: Awaited<ReturnType<typeof questionResultsIn>>, id: string) => body.options.find((o) => o.optionId === id)!;

beforeEach(() => forgetNearMemo());

describe('answering', () => {
  it('records an answer and a skip, one tap each, and gives the person back only their own', async () => {
    const { ctx, store } = world();
    const mine = await answerIn(ctx, store, 'alice', 'dream', 'searching', 'home');
    expect(mine).toMatchObject({ optionId: 'searching', previous: null, shareStories: false });
    const skip = await answerIn(ctx, store, 'bob', 'dream', null, 'share');
    expect(skip.optionId).toBeNull();
    const list = await questionListIn(ctx, store, 'alice');
    expect(list.questions.map((q) => q.id)).toEqual(['dream', 'idol', 'lost-time', 'changed-mind', 'hard-choice', 'major']);
    expect(list.questions[0].mine?.optionId).toBe('searching');
    expect(list.questions[1].mine).toBeNull();
    // Signed out: the questions, no one's answers.
    expect((await questionListIn(ctx, store, null)).questions.every((q) => q.mine === null)).toBe(true);
    // The row keeps where the first answer came from.
    expect(ctx.state.get('playgroundAnswers', 'alice_dream')).toMatchObject({ uid: 'alice', source: 'home', setVersion: 1 });
  });

  it('refuses an unknown question (404) or option (400)', async () => {
    const { ctx, store } = world();
    await expect(answerIn(ctx, store, 'alice', 'nope', null, 'home')).rejects.toMatchObject({ code: 'not_found' });
    await expect(answerIn(ctx, store, 'alice', 'dream', 'maker', 'home')).rejects.toMatchObject({ code: 'invalid_request' });
  });

  it('a change within 10 minutes replaces the answer; a later one keeps the earlier in the history', async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'alice', 'dream', 'searching', 'home');
    ctx.clock.advance(60_000);
    const quick = await answerIn(ctx, store, 'alice', 'dream', 'doubting', 'questions');
    expect(quick.previous).toBeNull();
    ctx.clock.advance(OVERWRITE_MS + 1);
    const later = await answerIn(ctx, store, 'alice', 'dream', 'working', 'questions');
    expect(later.previous?.optionId).toBe('doubting');
    expect(ctx.state.get<{ source: string }>('playgroundAnswers', 'alice_dream')?.source).toBe('home');
  });

  it('takes an answer back with its history', async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'alice', 'dream', 'searching', 'home');
    await withdrawIn(ctx, store, 'alice', 'dream');
    expect(ctx.state.get('playgroundAnswers', 'alice_dream')).toBeNull();
    expect((await questionResultsIn(ctx, store, 'alice', 'dream')).mine).toBeNull();
  });

  it('turns the share switch only for an answer with an option', async () => {
    const { ctx, store } = world();
    await expect(setShareIn(ctx, store, 'alice', 'dream', true)).rejects.toBeInstanceOf(ApiFailure);
    await answerIn(ctx, store, 'alice', 'dream', null, 'home');
    await expect(setShareIn(ctx, store, 'alice', 'dream', true)).rejects.toMatchObject({ code: 'conflict' });
    await answerIn(ctx, store, 'alice', 'dream', 'working', 'home');
    await setShareIn(ctx, store, 'alice', 'dream', true);
    expect((await questionResultsIn(ctx, store, 'alice', 'dream')).mine?.shareStories).toBe(true);
  });
});

describe('the counts', () => {
  async function answers(w: World, n: number, pick: (i: number) => string | null) {
    for (let i = 0; i < n; i++) await answerIn(w.ctx, w.store, `p${i}`, 'dream', pick(i), 'questions');
  }

  it('says no one answered yet, and counts skips apart', async () => {
    const w = world();
    expect((await questionResultsIn(w.ctx, w.store, null, 'dream')).state).toEqual({ kind: 'none' });
    await answers(w, 2, () => null);
    const body = await questionResultsIn(w.ctx, w.store, null, 'dream');
    expect(body.state).toEqual({ kind: 'none' });
    expect(body.skipped).toBe(2);
  });

  it('under 10 answers shows how many, never a share', async () => {
    const w = world();
    await answers(w, 7, (i) => (i < 6 ? 'working' : 'doubting'));
    const body = await questionResultsIn(w.ctx, w.store, null, 'dream');
    expect(body.state).toEqual({ kind: 'counting', answered: 7 });
    expect(JSON.stringify(body)).not.toMatch(/pct/);
  });

  it('from 10: shares in steps of 5 % summing to 100, 「少數」 under 3, and never the total', async () => {
    const w = world();
    // 7 working, 2 doubting (few), 3 searching, 0 not-started, and 4 skips.
    await answers(w, 16, (i) => (i < 7 ? 'working' : i < 9 ? 'doubting' : i < 12 ? 'searching' : null));
    const body = await questionResultsIn(w.ctx, w.store, null, 'dream');
    expect(body.state.kind).toBe('shares');
    if (body.state.kind !== 'shares') return;
    const s = body.state.shares;
    expect(s.doubting).toEqual({ few: true });
    expect(s['not-started']).toEqual({ pct: 0 });
    const pcts = Object.values(s).flatMap((x) => ('pct' in x ? [x.pct] : []));
    for (const p of pcts) expect(p % 5).toBe(0);
    // Shares of the 10 who chose an option that isn't 「少數」 (lib/playground/shares): nothing left over to give it away.
    expect(s.working).toEqual({ pct: 70 });
    expect(s.searching).toEqual({ pct: 30 });
    expect(body.skipped).toBe(4);
    expect(body.state).not.toHaveProperty('answered');
  });

  it("a signed-out reader's answer is never counted (it stays on their device)", async () => {
    const w = world();
    const before = await questionResultsIn(w.ctx, w.store, null, 'dream');
    expect(before.mine).toBeNull();
    expect(Object.keys(w.ctx.state.dump())).not.toContain('playgroundAnswers');
  });
});

describe('the stories', () => {
  it('finds the cards nearest the option by its anchor — an anonymous one without its byline — never a private one', async () => {
    const { ctx, store } = world();
    const body = await questionResultsIn(ctx, store, null, 'dream');
    const working = optionOfBody(body, 'working');
    expect(working.same.cards).toEqual([]);
    expect(ids(working.near.cards)).toEqual(expect.arrayContaining(['bobNear', 'bobAnon']));
    expect(ids(working.near.cards)).not.toContain('bobPrivate');
    const anon = working.near.cards.find((c) => c.id === 'bobAnon')!;
    expect(anon.author).toBeNull();
    expect(JSON.stringify({ ...anon, id: undefined })).not.toMatch(/bob|"BO"/i);
    // No tags on the playground's cards (no AI words on screen).
    expect(working.near.cards.every((c) => c.tags.length === 0)).toBe(true);
    // Carol's doubt stands under 「最近開始懷疑」, not under 「一直有」.
    expect(ids(optionOfBody(body, 'doubting').near.cards)).toContain('carolDoubt');
    expect(ids(working.near.cards)).not.toContain('carolDoubt');
  });

  it("people like you: a sharer's named public cards, never their anonymous or private one", async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'bob', 'dream', 'working', 'home');
    // Not until Bob lets them stand there.
    expect(optionOfBody(await questionResultsIn(ctx, store, 'alice', 'dream'), 'working').same.cards).toEqual([]);
    await setShareIn(ctx, store, 'bob', 'dream', true);
    const working = optionOfBody(await questionResultsIn(ctx, store, 'alice', 'dream'), 'working');
    expect(ids(working.same.cards)).toEqual(['bobNear']);
    expect(working.same.cards[0].author?.handle).toBe('bob');
    // The layers never show one card twice: what 「跟你一樣的人」 holds leaves the near layer.
    expect(ids(working.near.cards)).not.toContain('bobNear');
    expect(ids(working.near.cards)).toContain('bobAnon');
    // He changes his answer: his cards move with it.
    ctx.clock.advance(OVERWRITE_MS + 1);
    await answerIn(ctx, store, 'bob', 'dream', 'doubting', 'questions');
    const after = await questionResultsIn(ctx, store, 'alice', 'dream');
    expect(optionOfBody(after, 'working').same.cards).toEqual([]);
    expect(ids(optionOfBody(after, 'doubting').same.cards)).toEqual(['bobNear']);
  });

  it('a card written from the option stands there only while it is public and named', async () => {
    const { ctx, store } = world();
    await putCardLinkIn(ctx, store, 'carol', 'carolDoubt', 'dream', 'doubting');
    await putCardLinkIn(ctx, store, 'bob', 'bobAnon', 'dream', 'doubting');
    await putCardLinkIn(ctx, store, 'bob', 'bobPrivate', 'dream', 'doubting');
    const doubting = optionOfBody(await questionResultsIn(ctx, store, 'alice', 'dream'), 'doubting');
    expect(ids(doubting.same.cards)).toEqual(['carolDoubt']);
    // Only its author links a card.
    await expect(putCardLinkIn(ctx, store, 'alice', 'bobNear', 'dream', 'working')).rejects.toMatchObject({ code: 'not_found' });
    // The card page's line: the reader sees the question, never the option; its author sees both.
    expect(await cardLineIn(ctx, store, 'alice', 'carolDoubt')).toEqual({ questionId: 'dream' });
    expect(await cardLineIn(ctx, store, 'carol', 'carolDoubt')).toEqual({ questionId: 'dream', optionId: 'doubting' });
    // An anonymous card's link is counted, never shown to anyone but its author.
    expect(await cardLineIn(ctx, store, 'alice', 'bobAnon')).toEqual({ questionId: null });
    expect(await cardLineIn(ctx, store, null, 'bobAnon')).toEqual({ questionId: null });
    // 從這一題拿掉: its author alone.
    await expect(deleteCardLinkIn(ctx, store, 'alice', 'carolDoubt')).rejects.toMatchObject({ code: 'not_found' });
    await deleteCardLinkIn(ctx, store, 'carol', 'carolDoubt');
    expect(optionOfBody(await questionResultsIn(ctx, store, 'alice', 'dream'), 'doubting').same.cards).toEqual([]);
  });

  it("a block hides the blocked person's named cards — never their anonymous one — whoever blocked whom", async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'bob', 'dream', 'working', 'home');
    await setShareIn(ctx, store, 'bob', 'dream', true);
    // Dave blocked Bob.
    const daves = optionOfBody(await questionResultsIn(ctx, store, 'dave', 'dream'), 'working');
    expect(daves.same.cards).toEqual([]);
    expect(ids(daves.near.cards)).toContain('bobAnon');
    expect(ids(daves.near.cards)).not.toContain('bobNear');
    // Bob blocks Alice: his named cards leave her lists too, his anonymous one stays.
    ctx.state.put('users/bob/blocks', 'alice', { blockedUid: 'alice' });
    const alices = optionOfBody(await questionResultsIn(ctx, store, 'alice', 'dream'), 'working');
    expect(alices.same.cards).toEqual([]);
    expect(ids(alices.near.cards)).toContain('bobAnon');
  });

  it("never shows a reader their own cards, and leaves out what isn't listed for strangers or is in the trash", async () => {
    const { ctx, store } = world();
    const bobs = optionOfBody(await questionResultsIn(ctx, store, 'bob', 'dream'), 'working');
    expect(ids(bobs.near.cards)).not.toContain('bobNear');
    expect(ids(bobs.near.cards)).not.toContain('bobAnon');
    ctx.state.seed('cardSignatures', { bobNear: { listedForStrangers: false } });
    ctx.state.merge('cards', 'bobAnon', { trashedAt: at('2026-12-05T00:00:00Z') });
    forgetNearMemo();
    const working = optionOfBody(await questionResultsIn(ctx, store, null, 'dream'), 'working');
    expect(ids(working.near.cards)).toEqual([]);
  });

  it('puts a story under one option of a page only: the one it stands nearest', async () => {
    // A card between two anchors (the UI review: one card above τ for every option was every option's only preview).
    const blend = (q: string, a: string, b: string, wa: number) => {
      const ea = ANCHORS.entries[anchorKey(q, a)];
      const eb = ANCHORS.entries[anchorKey(q, b)];
      const mix = (x: string, y: string) => decodeVector(x).map((v, i) => wa * v + (1 - wa) * decodeVector(y)[i]);
      return { insight: mix(ea.insight, eb.insight), situation: mix(ea.situation, eb.situation) };
    };
    const v = blend('dream', 'working', 'doubting', 0.4);
    const base = { cardId: 'between', authorId: 'erinX', visibility: 'public' as const, part: 0, embedModel: ANCHORS.model, insightScore: 0.5, coreInsight: '', situation: '', lifeDomain: '', span: '' };
    const { ctx, store } = world([
      { ...base, channel: 'insight', vector: v.insight },
      { ...base, channel: 'situation', vector: v.situation },
    ]);
    ctx.state.seed('cards', { between: card('erinX') });
    const body = await questionResultsIn(ctx, store, null, 'dream');
    const all = body.options.flatMap((o) => [...ids(o.same.cards), ...ids(o.near.cards)]);
    expect(new Set(all).size).toBe(all.length);
    expect(ids(optionOfBody(body, 'doubting').near.cards)).toContain('between');
    expect(ids(optionOfBody(body, 'working').near.cards)).not.toContain('between');
    // A further page of an option keeps to its own share too.
    expect(ids((await storyPageIn(ctx, store, null, 'dream', 'working', 'near', 0)).cards)).not.toContain('between');
  });

  it('pages a layer past its first cards', async () => {
    const { ctx, store } = world();
    const page = await storyPageIn(ctx, store, null, 'dream', 'working', 'near', 0);
    expect(ids(page.cards)).toEqual(expect.arrayContaining(['bobNear', 'bobAnon']));
    expect(page.more).toBe(false);
    await expect(storyPageIn(ctx, store, null, 'dream', 'nope', 'near', 0)).rejects.toMatchObject({ code: 'invalid_request' });
  });

  it('給你的故事: the cards near what the reader chose, skips voting for nothing', async () => {
    const { ctx, store } = world();
    expect((await forYouIn(ctx, store, 'alice')).cards).toEqual([]);
    await answerIn(ctx, store, 'alice', 'idol', null, 'home');
    expect((await forYouIn(ctx, store, 'alice')).cards).toEqual([]);
    await answerIn(ctx, store, 'alice', 'dream', 'doubting', 'home');
    const picks = await forYouIn(ctx, store, 'alice');
    expect(ids(picks.cards)[0]).toBe('carolDoubt');
    expect(ids(picks.cards)).not.toContain('aliceOwn');
  });
});

describe('a signed-out reader signing in', () => {
  it("joins the device's answers to the account, the account's own winning, nothing stale or unknown", async () => {
    const { ctx, store } = world();
    await answerIn(ctx, store, 'alice', 'dream', 'working', 'home');
    const now = new Date(ctx.clock.now());
    const joined = await claimIn(ctx, store, 'alice', [
      { questionId: 'dream', optionId: 'doubting', at: now.toISOString() },
      { questionId: 'idol', optionId: 'maker', at: now.toISOString() },
      { questionId: 'major', optionId: null, at: now.toISOString() },
      { questionId: 'lost-time', optionId: 'not-an-option', at: now.toISOString() },
      { questionId: 'hard-choice', optionId: 'trusted', at: new Date(now.getTime() - 40 * 24 * 3600_000).toISOString() },
      { questionId: 'nope', optionId: null, at: now.toISOString() },
    ]);
    expect(joined).toBe(2);
    const list = await questionListIn(ctx, store, 'alice');
    const by = Object.fromEntries(list.questions.map((q) => [q.id, q.mine?.optionId]));
    expect(by).toEqual({ dream: 'working', idol: 'maker', 'lost-time': undefined, 'changed-mind': undefined, 'hard-choice': undefined, major: null });
    expect(ctx.state.get<{ source: string }>('playgroundAnswers', 'alice_idol')?.source).toBe('device');
  });
});
