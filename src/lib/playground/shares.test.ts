import { describe, expect, it } from 'vitest';
import { largestRemainder, shareState } from './shares';

// What a question's results may say about how people answered: small numbers protect people (no shares under 10
// answers, 「少數」 under 3, steps of 5 % under 50), and what is shown never adds up past 100.
const OPTIONS = ['a', 'b', 'c', 'd'];
const counts = (a: number, b: number, c: number, d: number, skipped = 0) => ({ byOption: { a, b, c, d }, skipped });

describe('shareState', () => {
  it('says nothing until someone chose an option (skips are counted apart)', () => {
    expect(shareState(counts(0, 0, 0, 0, 9), OPTIONS)).toEqual({ kind: 'none' });
  });

  it('under 10 answers: how many, never a share', () => {
    expect(shareState(counts(3, 3, 2, 0), OPTIONS)).toEqual({ kind: 'counting', answered: 8 });
    expect(shareState(counts(9, 0, 0, 0), OPTIONS)).toEqual({ kind: 'counting', answered: 9 });
  });

  it('from 10 to 49: steps of 5 %, 「少數」 for 1–2 people, an empty option 0', () => {
    const s = shareState(counts(7, 1, 3, 0), OPTIONS);
    // The shares are of the 10 who chose an option that isn't 「少數」, so nothing is left over to give b away.
    expect(s).toEqual({ kind: 'shares', shares: { a: { pct: 70 }, b: { few: true }, c: { pct: 30 }, d: { pct: 0 } } });
  });

  it('every option 「少數」 or empty: no share to show beside them', () => {
    const five = ['a', 'b', 'c', 'd', 'e'];
    const s = shareState({ byOption: { a: 2, b: 2, c: 2, d: 2, e: 2 }, skipped: 0 }, five);
    expect(s).toEqual({ kind: 'shares', shares: { a: { few: true }, b: { few: true }, c: { few: true }, d: { few: true }, e: { few: true } } });
  });

  it('from 50: whole percents', () => {
    const s = shareState(counts(26, 13, 11, 0), OPTIONS);
    expect(s).toEqual({ kind: 'shares', shares: { a: { pct: 52 }, b: { pct: 26 }, c: { pct: 22 }, d: { pct: 0 } } });
  });

  it('never sends the total beside the shares', () => {
    expect(JSON.stringify(shareState(counts(20, 2, 5, 3), OPTIONS))).not.toMatch(/answered|total|30/);
  });
});

describe('largestRemainder', () => {
  it('sums to exactly 100 in its steps', () => {
    for (const c of [[1, 1, 1], [7, 2, 3, 0], [13, 11, 9, 5], [1, 0, 0, 0]]) {
      for (const step of [1, 5]) {
        const out = largestRemainder(c, step);
        expect(out.reduce((s, n) => s + n, 0)).toBe(100);
        for (const n of out) expect(n % step).toBe(0);
      }
    }
  });

  it('gives a tie to the option listed first', () => {
    expect(largestRemainder([1, 1, 1])).toEqual([34, 33, 33]);
  });
});
