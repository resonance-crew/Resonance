import { createHash } from 'node:crypto';
import type { Card } from '@/lib/db/types';
import type { TranslationTarget } from '@/lib/text/translation';
import { storedTranslatedTags, tagsCurrent, tagsOfCard } from '@/lib/text/summaryTags';
import type { SummaryTranslationsBody } from './schemas';

/**
 * A feed card's title and excerpt, translated by AI when the card is
 * published or an edit to it is applied (round 25 §F7) — so a list never asks
 * for a translation and never swaps one in under the reader's thumb: it
 * arrives with the card, and the reader's 自動翻譯 switch decides whether it
 * is shown.
 *
 * Stored on the card, server-only (the rules take it from no client):
 *
 *   summaryTranslations = { of, tagsOf?, en?: { title, excerpt, tags? }, "zh-TW"?: { title, excerpt, tags? } }
 *
 * `of` is the hash of the title and excerpt they were made from
 * (summaryHash); a FeedCard carries them only while it still matches the
 * card (presentSummaryTranslations), so an edit made from a build that
 * doesn't make them never shows a stale one. The card's tags are translated
 * in the same call (2026-11-26), kept with the tags they were made from
 * (`tagsOf`, lib/text/summaryTags) and carried only while those are the
 * card's tags. Only a published, public card
 * not in the trash carries any; making them for any other card removes
 * them. A failure never fails the save: the card simply has none until its
 * next edit (or the backfill, scripts/backfill.ts summary-translations).
 *
 * This half only reads them and imports no model (lists are drawn by routes
 * that run beside Firestore); making them is ./summaryTranslationsMake.
 */

/** What summaryTranslations were made from: the card's title and list excerpt. */
export function summaryHash(title: string, excerpt: string): string {
  return createHash('sha256').update(JSON.stringify([title, excerpt])).digest('base64url').slice(0, 22);
}

const LANGS: readonly TranslationTarget[] = ['en', 'zh-TW'];

/** Whether a card may carry translated summaries: published, public and not in the trash. */
export function carries(card: { publishedAt?: unknown; visibility?: unknown; trashedAt?: unknown }): boolean {
  return card.publishedAt != null && card.visibility === 'public' && card.trashedAt == null;
}

function entryOf(v: unknown): { title: string; excerpt: string } | null {
  if (!v || typeof v !== 'object') return null;
  const { title, excerpt } = v as Record<string, unknown>;
  return typeof title === 'string' && title && typeof excerpt === 'string' ? { title, excerpt } : null;
}

type SummaryCard = Pick<Card, 'publishedAt' | 'visibility' | 'trashedAt'> & { summaryTranslations?: unknown; tags?: unknown };

/**
 * A card's stored translations as a FeedCard carries them — only a public,
 * published card's, only while `of` still matches its title and the excerpt
 * shown beside them — else null. Each language carries `tags` only while
 * they were made from the card's tags as it has them.
 */
export function presentSummaryTranslations(card: SummaryCard, title: string, excerpt: string): SummaryTranslationsBody | null {
  const stored = card.summaryTranslations;
  if (!stored || typeof stored !== 'object' || !carries(card)) return null;
  const s = stored as Record<string, unknown>;
  if (s.of !== summaryHash(title, excerpt)) return null;
  const tags = tagsOfCard(card.tags);
  const out: SummaryTranslationsBody = {};
  for (const lang of LANGS) {
    const e = entryOf(s[lang]);
    if (!e) continue;
    const translatedTags = storedTranslatedTags(s, lang, tags);
    out[lang] = translatedTags ? { ...e, tags: translatedTags } : e;
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Whether the card's stored translations say all of it as a list shows it: its title and excerpt (presented at all)
 * and its tags — what the backfill asks to find the cards still owed some.
 */
export function summaryTranslationsCurrent(card: SummaryCard, title: string, excerpt: string): boolean {
  return presentSummaryTranslations(card, title, excerpt) !== null && tagsCurrent(card.summaryTranslations, tagsOfCard(card.tags));
}

