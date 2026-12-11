/**
 * What a question's results may say about how people answered (docs/playground/journey.md §4 step 3, ui-spec §4.4):
 * pure, no I/O — the server works it out and sends only what may be shown, so no client ever holds a number the page
 * would hide.
 *
 * Small numbers protect people (the brief: "protect individuals at small numbers"):
 * - under SHARES_MIN_ANSWERS answers, no share at all (only how many answered);
 * - an option fewer than FEW_UNDER people chose is "a few", never a number;
 * - while fewer than ROUND_COARSE_UNDER answered, shares go in steps of COARSE_STEP % (the critique's Should 5: at
 *   n = 10 an exact share moves 10 % with one person, so watching the page while a friend answers would tell what
 *   they chose);
 * - the total is never sent beside the shares (a "few" option's count would be the total less the others);
 * - nor may the shares themselves give a "few" option away: shown over everyone, they add up to 100 and the one
 *   「少數」 row is whatever the others leave (the flow test: 8 / 2 / 0 / 0 showed 80 % · 少數 · 0 % · 0 %, so 少數 was
 *   20 %, two people). So the shares are of the people who chose an option that isn't "few": the numbered rows add
 *   up to 100 among themselves and 「少數」 stands beside them with nothing left over to work out.
 * Shares are split by the largest remainder over the step, so the shown ones never add up to more than 100.
 */

export const SHARES_MIN_ANSWERS = 10;
export const FEW_UNDER = 3;
export const ROUND_COARSE_UNDER = 50;
export const COARSE_STEP = 5;

/** One option's share as a page may show it. */
export type OptionShare = { pct: number } | { few: true };

export type ShareState =
  /** No one answered (skips aside). */
  | { kind: 'none' }
  /** Some answered, too few to show shares: how many. */
  | { kind: 'counting'; answered: number }
  /** Enough answered: each option's share (no total). */
  | { kind: 'shares'; shares: Record<string, OptionShare> };

export interface QuestionCounts {
  /** Answers per option id (the question's options, each present). */
  byOption: Record<string, number>;
  /** Skips. */
  skipped: number;
}

/**
 * Largest remainder over steps of `step` %: each option gets floor(share / step) steps, and the steps left go to
 * the largest remainders (ties: the option listed first). Sums to exactly 100 when any answer exists.
 */
export function largestRemainder(counts: number[], step = 1): number[] {
  const total = counts.reduce((s, n) => s + n, 0);
  if (total <= 0) return counts.map(() => 0);
  const slots = Math.round(100 / step);
  const exact = counts.map((n) => (n / total) * slots);
  const floors = exact.map(Math.floor);
  let left = slots - floors.reduce((s, n) => s + n, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] += 1;
    left -= 1;
  }
  return floors.map((n) => n * step);
}

/** What a question's results may show, from its counts (options in the order given). */
export function shareState(counts: QuestionCounts, optionIds: readonly string[]): ShareState {
  const values = optionIds.map((id) => Math.max(0, counts.byOption[id] ?? 0));
  const answered = values.reduce((s, n) => s + n, 0);
  if (answered === 0) return { kind: 'none' };
  if (answered < SHARES_MIN_ANSWERS) return { kind: 'counting', answered };
  const few = values.map((n) => n > 0 && n < FEW_UNDER);
  // Shares among the options that aren't "few" (see above): a "few" option counts for nothing in them.
  const pcts = largestRemainder(
    values.map((n, i) => (few[i] ? 0 : n)),
    answered < ROUND_COARSE_UNDER ? COARSE_STEP : 1,
  );
  const shares: Record<string, OptionShare> = {};
  optionIds.forEach((id, i) => {
    shares[id] = few[i] ? { few: true } : { pct: pcts[i] };
  });
  return { kind: 'shares', shares };
}
