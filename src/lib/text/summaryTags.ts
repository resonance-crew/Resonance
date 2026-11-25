/**
 * A card's tags translated by AI beside its title and excerpt (the feed's `summaryTranslations`, 2026-11-26: with
 * 自動翻譯 on, a translated card kept its tags in the original language). Stored as
 *
 *   summaryTranslations = { of, tagsOf?: string[], en?: { title, excerpt, tags? }, "zh-TW"?: { … } }
 *
 * `tagsOf` is the card's tags as they were when translated — the tags are not in `of` (summaryHash covers the title
 * and excerpt), so translations made before tags were translated stay current, and a change to the tags alone makes
 * them again without touching what `of` says. Each language's `tags` hold one translated tag per original, in order.
 *
 * Pure (no Node module): the server's lists and the browser's Firestore reads check them alike.
 */

/** How long a translated tag may be (an original is a short word or two; a translation a little longer). */
export const TRANSLATED_TAG_MAX_CHARS = 40;

/** The card's tags as stored: the strings, in order. */
export function tagsOfCard(tags: unknown): string[] {
  return Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [];
}

/** Two tag lists alike, in order. */
export function sameTags(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

/**
 * Whether the stored translations say the card's tags as it has them now — always so for a card with no tags
 * (nothing to translate), never for stored ones made before tags were translated (no `tagsOf`).
 */
export function tagsCurrent(stored: unknown, tags: readonly string[]): boolean {
  if (!tags.length) return true;
  const of = stored && typeof stored === 'object' ? (stored as Record<string, unknown>).tagsOf : undefined;
  return Array.isArray(of) && sameTags(tagsOfCard(of), tags) && of.length === tags.length;
}

/** One language's translated tags when they are `count` non-empty strings, else null. */
export function translatedTagsOf(v: unknown, count: number): string[] | null {
  if (!count || !Array.isArray(v) || v.length !== count) return null;
  return v.every((t) => typeof t === 'string' && t.trim()) ? (v as string[]) : null;
}

/**
 * The card's tags in one language of its stored translations: only while `tagsOf` is the card's tags now, and the
 * language holds one for each — else null (the original tags are shown).
 */
export function storedTranslatedTags(stored: unknown, lang: string, tags: readonly string[]): string[] | null {
  if (!tags.length || !stored || typeof stored !== 'object' || !tagsCurrent(stored, tags)) return null;
  const entry = (stored as Record<string, unknown>)[lang];
  return entry && typeof entry === 'object' ? translatedTagsOf((entry as Record<string, unknown>).tags, tags.length) : null;
}
