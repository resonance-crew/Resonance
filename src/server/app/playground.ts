import { ApiFailure } from '@/lib/api/v1/http';
import { toFeedCard } from '@/lib/api/v1/present';
import type { FeedCardBody } from '@/lib/api/v1/schemas';
import type { ListCard } from '@/lib/api/v1/summary';
import { unlistedCard } from '@/lib/cards/blank';
import anchorsJson from '@/lib/playground/anchors.json';
import { anchorKey, decodeVector, type AnchorFile } from '@/lib/playground/anchorCodec';
import { QUESTIONS, QUESTION_SET_VERSION, optionOf, questionById, type PlaygroundQuestion } from '@/lib/playground/questions';
import { shareState } from '@/lib/playground/shares';
import type {
  CardLineBody,
  DeviceAnswer,
  ForYouBody,
  MyAnswerBody,
  OptionStoriesBody,
  QuestionListBody,
  QuestionResultsBody,
  StoryPageBody,
} from '@/lib/playground/types';
import { cardScore, matchCards, mmr, relevance, type Candidate, type MatchCard, type PartVector, type PoolStats, type TasteVote } from '@/lib/recommend/match';
import type { ServerCtx } from '@/server/ctx';
import { blockHides, inTrash } from '@/server/domain/visibility';
import { cardLinkRow, type AnswerSource, type PlaygroundStore, type StoredAnswer } from '@/server/ports/playground';
import { cachedPoolStats, cachedPublicPool } from './recommendPool';
import { authorsOf } from './viewer';

/**
 * The playground's question-first experiment (docs/playground/journey.md, ui-spec.md) as services on the ports:
 * answers, counts, and the stories an option leads to. Nothing here feeds production: answers never reach
 * `readerSignals` or the recommendations, and `src/lib/recommend` is only read (its scoring, its pool).
 *
 * Safety (.claude/rules/safety.md), checked here on every read:
 * - 「跟你一樣的人」 (`same`) shows only **named** public cards — of people who chose the option and let their stories
 *   stand there, or written from it — never an anonymous or private card: listing one there would say who chose what.
 *   A block either way hides that person's cards.
 * - 「跟這個選項有關的故事」 (`near`) is chosen by the cards' vectors alone, whoever chose what: an anonymous public card
 *   may stand there without its byline (toFeedCard), and the viewer's blocks never take one away (blockHides).
 * - No count is ever sent beside shares (lib/playground/shares), and no one's answer but the viewer's own.
 */

/** The anchors' vectors, made offline (scripts/playground/embedAnchors.ts). */
const ANCHORS = anchorsJson as AnchorFile;

/** A change of answer within this long replaces the last one instead of adding to the history (a mis-tap). */
export const OVERWRITE_MS = 10 * 60_000;
/** Earlier answers kept per question. */
export const ANSWER_HISTORY_MAX = 12;
/** A device's answer older than this isn't claimed at sign-in. */
export const CLAIM_MAX_AGE_MS = 30 * 24 * 60 * 60_000;
/** At most this many device answers in one claim. */
export const CLAIM_MAX = 24;

/** Cards each layer shows in the results before 「看更多」, and per page after. */
export const FIRST_STORIES = 3;
export const STORY_PAGE = 6;
/** People whose stories may stand under an option, read per option; their latest cards each. */
const SHARERS_MAX = 12;
const CARDS_PER_SHARER = 6;
const LINKS_MAX = 30;
/** The nearest cards an option keeps (after MMR, at most AUTHOR_MAX by one author). */
const NEAR_MAX = 24;
/** Cards read to choose them from. */
const NEAR_POOL = 60;
/** What 給你的故事 shows at most. */
const FOR_YOU = 8;
/** An option's ranked nearest cards are kept by this instance as long as the pool is (recommendPool POOL_MEMO_MS). */
const NEAR_MEMO_MS = 5 * 60_000;

/* ───────────── what the routes check ───────────── */

export function questionOr404(id: string): PlaygroundQuestion {
  const q = questionById(id);
  if (!q) throw new ApiFailure('not_found', 'No such question.');
  return q;
}

/** An option of the question, or null for a skip; anything else is a 400. */
export function optionOr400(question: PlaygroundQuestion, optionId: unknown): string | null {
  if (optionId === null) return null;
  if (typeof optionId === 'string' && optionOf(question, optionId)) return optionId;
  throw new ApiFailure('invalid_request', 'No such option.');
}

/* ───────────── answers ───────────── */

function myAnswer(a: StoredAnswer | null): MyAnswerBody | null {
  if (!a) return null;
  const last = a.history[a.history.length - 1];
  return {
    optionId: a.optionId,
    at: a.at.toISOString(),
    previous: last ? { optionId: last.optionId, at: last.at.toISOString() } : null,
    shareStories: a.shareStories,
  };
}

/**
 * Answer a question (or skip it: `optionId` null). A change within OVERWRITE_MS replaces the last answer; an older
 * one goes into the history (at most ANSWER_HISTORY_MAX). Where the first answer came from is kept.
 */
export async function answerIn(
  ctx: ServerCtx,
  store: PlaygroundStore,
  uid: string,
  questionId: string,
  optionId: string | null,
  source: AnswerSource,
): Promise<MyAnswerBody> {
  const q = questionOr404(questionId);
  optionOr400(q, optionId);
  const now = new Date(ctx.clock.now());
  const old = await store.getAnswer(uid, questionId);
  const overwrite = old != null && now.getTime() - old.at.getTime() < OVERWRITE_MS;
  const history = old ? (overwrite ? old.history : [...old.history, { optionId: old.optionId, at: old.at }].slice(-ANSWER_HISTORY_MAX)) : [];
  const next: StoredAnswer = {
    uid,
    questionId,
    optionId,
    at: now,
    firstAt: old?.firstAt ?? now,
    history,
    shareStories: old?.shareStories ?? false,
    source: old?.source ?? source,
    setVersion: QUESTION_SET_VERSION,
  };
  await store.putAnswer(next);
  return myAnswer(next)!;
}

/** Take back an answer and its history. */
export async function withdrawIn(_ctx: ServerCtx, store: PlaygroundStore, uid: string, questionId: string): Promise<void> {
  questionOr404(questionId);
  await store.deleteAnswer(uid, questionId);
}

/** 「把我的故事也放在這裡」 on or off: only for an answer that chose an option. */
export async function setShareIn(_ctx: ServerCtx, store: PlaygroundStore, uid: string, questionId: string, on: boolean): Promise<void> {
  questionOr404(questionId);
  const a = await store.getAnswer(uid, questionId);
  if (!a || a.optionId === null) throw new ApiFailure('conflict', 'Answer with an option first.');
  if (a.shareStories === on) return;
  await store.putAnswer({ ...a, shareStories: on });
}

/**
 * A device's answers, made before its reader signed in, joined to their account (journey §5): only questions the
 * account hasn't answered (the server's answer wins), only valid options, only from the last 30 days. How many joined.
 */
export async function claimIn(ctx: ServerCtx, store: PlaygroundStore, uid: string, answers: DeviceAnswer[]): Promise<number> {
  const now = ctx.clock.now();
  const seen = new Set<string>();
  let joined = 0;
  for (const d of answers.slice(0, CLAIM_MAX)) {
    const q = questionById(d.questionId);
    if (!q || seen.has(q.id)) continue;
    seen.add(q.id);
    if (d.optionId !== null && !optionOf(q, d.optionId)) continue;
    const at = Date.parse(d.at);
    if (!Number.isFinite(at) || at > now + 60_000 || now - at > CLAIM_MAX_AGE_MS) continue;
    if (await store.getAnswer(uid, q.id)) continue;
    await store.putAnswer({
      uid,
      questionId: q.id,
      optionId: d.optionId,
      at: new Date(at),
      firstAt: new Date(at),
      history: [],
      shareStories: false,
      source: 'device',
      setVersion: QUESTION_SET_VERSION,
    });
    joined += 1;
  }
  return joined;
}

/** Every question, with the viewer's own answer to each. */
export async function questionListIn(_ctx: ServerCtx, store: PlaygroundStore, viewerId: string | null): Promise<QuestionListBody> {
  const mine = viewerId ? await store.answersOf(viewerId) : [];
  const by = new Map(mine.map((a) => [a.questionId, a]));
  return { questions: QUESTIONS.map((q) => ({ id: q.id, mine: myAnswer(by.get(q.id) ?? null) })) };
}

/* ───────────── the stories ───────────── */

/** Whether a card may stand in a list the playground shows anyone: published, public, out of the trash, listed. */
function listable(c: ListCard): boolean {
  return c.visibility === 'public' && c.publishedAt != null && !inTrash(c) && !unlistedCard(c);
}

interface Viewer {
  id: string | null;
  /** Whom the viewer blocked. */
  blocked: ReadonlySet<string>;
}

async function viewerOf(ctx: ServerCtx, viewerId: string | null): Promise<Viewer> {
  return { id: viewerId, blocked: viewerId ? await ctx.data.users.blockedBy(viewerId) : new Set() };
}

/**
 * Of these cards, the ones the viewer may be shown: not their own, listed for strangers, and no named card across a
 * block either way (journey §6: 「讀者和作者之間任何一方封鎖了對方，這張具名卡就不出現」) — the viewer's own blocks
 * (blockHides) and the authors who blocked the viewer. An anonymous card stays whoever blocked whom: hiding it would
 * tell its author.
 */
async function forViewer(ctx: ServerCtx, viewer: Viewer, cards: ListCard[]): Promise<ListCard[]> {
  const kept = cards.filter((c) => listable(c) && (viewer.id == null || c.authorId !== viewer.id) && !blockHides(c, viewer.blocked));
  if (!kept.length) return kept;
  const namedAuthors = [...new Set(kept.filter((c) => c.anonymous !== true).map((c) => c.authorId))];
  const [hidden, blockers] = await Promise.all([ctx.data.cards.unlistedForStrangers(kept.map((c) => c.id)), blockersOf(ctx, namedAuthors, viewer.id)]);
  return kept.filter((c) => !hidden.has(c.id) && !(c.anonymous !== true && blockers.has(c.authorId)));
}

/** Who among these authors blocked the viewer (users/{author}/blocks/{viewer}, one read each). */
async function blockersOf(ctx: ServerCtx, authors: string[], viewerId: string | null): Promise<Set<string>> {
  if (!viewerId || !authors.length) return new Set();
  const hits = await Promise.all(authors.map(async (a) => ((await ctx.data.users.hasBlocked(a, viewerId)) ? a : null)));
  return new Set(hits.filter((a): a is string => a != null));
}

/** Cards as the lists draw them: bylines for named ones only, stories read where no summary is kept, no tags. */
async function presentCards(ctx: ServerCtx, cards: ListCard[]): Promise<FeedCardBody[]> {
  const [authors] = await Promise.all([authorsOf(ctx.data.users, cards), ctx.data.cards.withStories(cards)]);
  return cards.map((c) => ({ ...toFeedCard(c, c.anonymous ? undefined : authors.get(c.authorId)), tags: [] }));
}

/**
 * 「跟你一樣的人」: the named public cards of people who chose the option and let them stand there, then those written
 * from it — each once, newest first within each, never anonymous, never across a block either way.
 */
async function sameCards(ctx: ServerCtx, store: PlaygroundStore, viewer: Viewer, questionId: string, optionId: string): Promise<ListCard[]> {
  const [sharers, links] = await Promise.all([store.sharers(questionId, optionId, SHARERS_MAX), store.linksTo(questionId, optionId, LINKS_MAX)]);
  const people = sharers.filter((uid) => uid !== viewer.id && !viewer.blocked.has(uid));
  const [pages, linked] = await Promise.all([
    Promise.all(people.map((uid) => ctx.data.cards.authorPage(uid, CARDS_PER_SHARER))),
    ctx.data.cards.listByIds(links.map((l) => l.cardId)),
  ]);
  const authorOfLink = new Map(links.map((l) => [l.cardId, l.authorId]));
  const all = [
    ...pages.flatMap((p) => p.cards).sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)),
    // A link only by the card's own author counts.
    ...linked.filter((c) => authorOfLink.get(c.id) === c.authorId),
  ];
  const seen = new Set<string>();
  const named = all.filter((c) => c.anonymous !== true && !seen.has(c.id) && seen.add(c.id));
  // A block either way hides them (forViewer).
  return forViewer(ctx, viewer, named);
}

interface AnchorCard {
  card: MatchCard;
  pool: PartVector[];
  stats: PoolStats;
}

/** An option's anchor as a card to compare the pool's cards with, and the pool (null without vectors for it). */
async function anchorCard(ctx: ServerCtx, questionId: string, optionId: string): Promise<AnchorCard | null> {
  const entry = ANCHORS.entries[anchorKey(questionId, optionId)];
  if (!entry) return null;
  const now = ctx.clock.now();
  const pool = await cachedPublicPool(ctx.vectors, ANCHORS.model, now, ctx.chatObjects);
  if (!pool.length) return null;
  const stats = cachedPoolStats(ctx.vectors, ANCHORS.model, pool, now);
  const id = `anchor:${anchorKey(questionId, optionId)}`;
  const parts: PartVector[] = [
    { cardId: id, channel: 'insight', part: 0, vector: decodeVector(entry.insight) },
    { cardId: id, channel: 'situation', part: 0, vector: decodeVector(entry.situation) },
  ];
  const [card] = matchCards(parts, stats, pool);
  return card ? { card, pool, stats } : null;
}

interface NearScored {
  card: MatchCard;
  /** cardScore against the option's anchor, less τ (so above 0). */
  score: number;
  author: string;
  stats: PoolStats;
}

/**
 * An option's nearest public cards, viewer aside: every pool card scored against the anchor (lib/recommend/match
 * cardScore: MaxSim of the insight parts' CSLS + β × the situation's), those nearer than the pool's median pair (τ)
 * kept — never padded with what doesn't fit — and listable.
 */
async function nearScored(ctx: ServerCtx, questionId: string, optionId: string): Promise<NearScored[]> {
  const anchor = await anchorCard(ctx, questionId, optionId);
  if (!anchor) return [];
  const scored = matchCards(anchor.pool, anchor.stats)
    .map((card) => ({ card, score: cardScore(anchor.card, card, anchor.stats) - anchor.stats.tau }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || (a.card.cardId < b.card.cardId ? -1 : 1))
    .slice(0, NEAR_POOL);
  const cards = new Map((await ctx.data.cards.listByIds(scored.map((s) => s.card.cardId))).map((c) => [c.id, c]));
  return scored.flatMap(({ card, score }) => {
    const c = cards.get(card.cardId);
    return c && listable(c) ? [{ card, score, author: c.anonymous ? `anon:${c.id}` : `author:${c.authorId}`, stats: anchor.stats }] : [];
  });
}

const nearMemo = new Map<string, { until: number; ids: Promise<Record<string, string[]>> }>();

/**
 * Each option's 「跟這個選項有關的故事」 for a whole question, viewer aside: a card near more than one option's anchor
 * goes to the one it is nearest (ties: the option listed first), so no story stands under two options of one page
 * (the UI review: one card scoring above τ for all four anchors was every option's only preview, while the meeting
 * wants each option's own people and stories). Then each option's share is chosen by MMR, at most two by one author
 * (an anonymous card its own author). Kept by this instance a few minutes.
 */
function nearRanking(ctx: ServerCtx, question: PlaygroundQuestion): Promise<Record<string, string[]>> {
  const now = ctx.clock.now();
  const memo = nearMemo.get(question.id);
  if (memo && memo.until > now) return memo.ids;
  const ids = (async () => {
    const optionIds = question.options.map((o) => o.id);
    const lists = await Promise.all(optionIds.map((id) => nearScored(ctx, question.id, id)));
    const best = new Map<string, { option: number; score: number }>();
    lists.forEach((list, i) =>
      list.forEach(({ card, score }) => {
        const was = best.get(card.cardId);
        if (!was || score > was.score) best.set(card.cardId, { option: i, score });
      }),
    );
    const out: Record<string, string[]> = {};
    optionIds.forEach((id, i) => {
      const own = lists[i].filter((s) => best.get(s.card.cardId)?.option === i);
      out[id] = own.length ? mmr(own, NEAR_MAX, own[0].stats).map((c) => c.card.cardId) : [];
    });
    return out;
  })();
  nearMemo.set(question.id, { until: now + NEAR_MEMO_MS, ids });
  ids.catch(() => nearMemo.delete(question.id));
  return ids;
}

/** For tests: forget the nearest cards this instance kept. */
export function forgetNearMemo(): void {
  nearMemo.clear();
}

/**
 * Both layers of every option of a question, for the viewer, each card once on the page: 「跟你一樣的人」 first (the
 * viewer's own option, then the others in order), then 「跟這個選項有關的故事」 less anything a 「跟你一樣的人」 shows.
 */
async function pageLayers(
  ctx: ServerCtx,
  store: PlaygroundStore,
  viewer: Viewer,
  question: PlaygroundQuestion,
  mineFirst: string | null,
): Promise<Record<string, { same: ListCard[]; near: ListCard[] }>> {
  const optionIds = question.options.map((o) => o.id);
  const order = mineFirst && optionIds.includes(mineFirst) ? [mineFirst, ...optionIds.filter((id) => id !== mineFirst)] : optionIds;
  const [sames, near] = await Promise.all([Promise.all(order.map((id) => sameCards(ctx, store, viewer, question.id, id))), nearRanking(ctx, question)]);
  const shown = new Set<string>();
  const same = sames.map((list) => list.filter((c) => !shown.has(c.id) && shown.add(c.id)));
  const nearIds = order.map((id) => (near[id] ?? []).filter((cid) => !shown.has(cid)));
  const found = new Map((await forViewer(ctx, viewer, await ctx.data.cards.listByIds([...new Set(nearIds.flat())]))).map((c) => [c.id, c]));
  const out: Record<string, { same: ListCard[]; near: ListCard[] }> = {};
  order.forEach((id, i) => {
    out[id] = { same: same[i], near: nearIds[i].flatMap((cid) => (found.has(cid) ? [found.get(cid)!] : [])) };
  });
  return out;
}

/**
 * A question's results (GET /api/playground/questions/{qid}): what may be said of how people answered, how many
 * skipped, the viewer's own answer, and each option's first stories in both layers. A viewer signed out has no
 * answer here (theirs is kept on their device and isn't counted).
 */
export async function questionResultsIn(
  ctx: ServerCtx,
  store: PlaygroundStore,
  viewerId: string | null,
  questionId: string,
): Promise<QuestionResultsBody> {
  const q = questionOr404(questionId);
  const optionIds = q.options.map((o) => o.id);
  const [counts, mine, viewer] = await Promise.all([
    store.countAnswers(q.id, optionIds),
    viewerId ? store.getAnswer(viewerId, q.id) : null,
    viewerOf(ctx, viewerId),
  ]);
  const all = await pageLayers(ctx, store, viewer, q, mine?.optionId ?? null);
  const layers = optionIds.map((id) => all[id]);
  const firsts = layers.map((l) => ({ same: l.same.slice(0, FIRST_STORIES), near: l.near.slice(0, FIRST_STORIES) }));
  const presented = await presentCards(ctx, firsts.flatMap((f) => [...f.same, ...f.near]));
  const byId = new Map(presented.map((c) => [c.id, c]));
  const options: OptionStoriesBody[] = optionIds.map((id, i) => ({
    optionId: id,
    same: { cards: firsts[i].same.map((c) => byId.get(c.id)!).filter(Boolean), more: layers[i].same.length > FIRST_STORIES },
    near: { cards: firsts[i].near.map((c) => byId.get(c.id)!).filter(Boolean), more: layers[i].near.length > FIRST_STORIES },
  }));
  return { questionId: q.id, state: shareState(counts, optionIds), skipped: counts.skipped, mine: myAnswer(mine), options };
}

/** A further page of one layer of an option's stories (`cursor`: how many were shown already). */
export async function storyPageIn(
  ctx: ServerCtx,
  store: PlaygroundStore,
  viewerId: string | null,
  questionId: string,
  optionId: string,
  layer: 'same' | 'near',
  cursor: number,
): Promise<StoryPageBody> {
  const q = questionOr404(questionId);
  if (optionOr400(q, optionId) === null) throw new ApiFailure('invalid_request', 'No such option.');
  const [viewer, mine] = await Promise.all([viewerOf(ctx, viewerId), viewerId ? store.getAnswer(viewerId, q.id) : null]);
  const { same, near } = (await pageLayers(ctx, store, viewer, q, mine?.optionId ?? null))[optionId];
  const list = layer === 'same' ? same : near;
  const start = Math.max(0, Math.floor(cursor));
  const page = list.slice(start, start + STORY_PAGE);
  return { cards: await presentCards(ctx, page), more: start + STORY_PAGE < list.length };
}

/**
 * 給你的故事 (journey §8): each option the viewer chose (skips vote for nothing) is one vote of taste, the public
 * cards are scored by lib/recommend/match relevance and chosen by MMR, at most two by one author. Read only: nothing
 * is written for it, and the production picks never see it.
 */
export async function forYouIn(ctx: ServerCtx, store: PlaygroundStore, viewerId: string): Promise<ForYouBody> {
  const answers = (await store.answersOf(viewerId)).filter((a) => a.optionId !== null && questionById(a.questionId));
  if (!answers.length) return { cards: [] };
  const anchors = (await Promise.all(answers.map((a) => anchorCard(ctx, a.questionId, a.optionId!)))).filter((a): a is AnchorCard => !!a);
  if (!anchors.length) return { cards: [] };
  const { pool, stats } = anchors[0];
  const taste: TasteVote[] = anchors.map((a) => ({ card: a.card, weight: 1 }));
  const scored = matchCards(pool, stats)
    .map((card) => ({ card, score: relevance(card, taste, stats) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || (a.card.cardId < b.card.cardId ? -1 : 1))
    .slice(0, NEAR_POOL);
  const viewer = await viewerOf(ctx, viewerId);
  const cards = new Map((await forViewer(ctx, viewer, await ctx.data.cards.listByIds(scored.map((s) => s.card.cardId)))).map((c) => [c.id, c]));
  const candidates: Candidate[] = scored.flatMap(({ card, score }) => {
    const c = cards.get(card.cardId);
    return c ? [{ card, score, author: c.anonymous ? `anon:${c.id}` : `author:${c.authorId}` }] : [];
  });
  const chosen = mmr(candidates, FOR_YOU, stats).map((c) => cards.get(c.card.cardId)!);
  return { cards: await presentCards(ctx, chosen) };
}

/* ───────────── a card written from a question ───────────── */

const LINK_CARD_FIELDS = ['authorId', 'visibility', 'publishedAt', 'anonymous', 'trashedAt'] as const;

/** Link the author's card to the question (and option) it was written from. Anyone but its author: 404. */
export async function putCardLinkIn(
  ctx: ServerCtx,
  store: PlaygroundStore,
  uid: string,
  cardId: string,
  questionId: string,
  optionId: string | null,
): Promise<void> {
  const q = questionOr404(questionId);
  optionOr400(q, optionId);
  const card = await ctx.data.cards.get(cardId, LINK_CARD_FIELDS);
  if (!card || card.authorId !== uid) throw new ApiFailure('not_found', 'No such card.');
  await store.putLink(cardLinkRow(cardId, uid, q.id, optionId, new Date(ctx.clock.now())));
}

/** 從這一題拿掉: its author takes the link away. Anyone else: 404. */
export async function deleteCardLinkIn(_ctx: ServerCtx, store: PlaygroundStore, uid: string, cardId: string): Promise<void> {
  const link = await store.getLink(cardId);
  if (!link || link.authorId !== uid) throw new ApiFailure('not_found', 'No such link.');
  await store.deleteLink(cardId);
}

/**
 * The card page's line 「回答「…」」 (ui-spec §6): the question a card was written from, to its author always (with the
 * option), and to anyone else only while the card is listable and named and no block of the viewer's hides it.
 */
export async function cardLineIn(ctx: ServerCtx, store: PlaygroundStore, viewerId: string | null, cardId: string): Promise<CardLineBody> {
  const link = await store.getLink(cardId);
  if (!link || !questionById(link.questionId)) return { questionId: null };
  const card = await ctx.data.cards.get(cardId, LINK_CARD_FIELDS);
  if (!card || card.authorId !== link.authorId) return { questionId: null };
  if (viewerId && card.authorId === viewerId) return { questionId: link.questionId, optionId: link.optionId };
  const named = card.anonymous !== true && card.visibility === 'public' && card.publishedAt != null && !inTrash(card);
  if (!named) return { questionId: null };
  // A block either way (journey §6): the line is for named cards, so it isn't answered across one.
  if (viewerId && ((await ctx.data.users.hasBlocked(viewerId, card.authorId)) || (await ctx.data.users.hasBlocked(card.authorId, viewerId)))) {
    return { questionId: null };
  }
  return { questionId: link.questionId };
}
