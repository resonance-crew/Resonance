import { describe, expect, it } from 'vitest';
import { shareState, type OptionShare } from './shares';

// Flow test (2026-12-11, emulator run of docs/playground/journey.md §4 step 3): with 10 answers on `dream`
// (working 8, not-started 2, the rest 0) the page showed 「80% · 少數 · 0% · 0%」 — and since the shown shares are
// split to add up to exactly 100, the 「少數」 row is 100 − 80 − 0 − 0 = 20 %, i.e. two of the ten people the page
// had just said had answered (「目前 9 人回答」 one answer earlier). 「少數」 is meant to keep a number off an option
// fewer than 3 people chose (journey §4 step 3, shares.ts "Small numbers protect people"); it must not be the one
// figure the others leave over.

const DREAM = ['working', 'not-started', 'searching', 'doubting'] as const;

/** What a reader can work out for the one 「少數」 option: 100 minus every share the page shows. */
function leftOver(shares: Record<string, OptionShare>): number {
  return 100 - Object.values(shares).reduce((s, v) => s + ('pct' in v ? v.pct : 0), 0);
}

describe('a 「少數」 option among shares', () => {
  it('cannot be worked out as 100 minus the shown shares when it is the only one', () => {
    const state = shareState({ byOption: { working: 8, 'not-started': 2, searching: 0, doubting: 0 }, skipped: 0 }, DREAM);
    expect(state.kind).toBe('shares');
    if (state.kind !== 'shares') return;
    expect(state.shares['not-started']).toEqual({ few: true });
    // Its real share is 20 %; the page must not let a reader arrive at it from the other rows.
    expect(leftOver(state.shares)).not.toBe(20);
  });

  it('the same holds further from the threshold (two of fourteen)', () => {
    const state = shareState({ byOption: { working: 7, 'not-started': 5, searching: 2, doubting: 0 }, skipped: 3 }, DREAM);
    if (state.kind !== 'shares') throw new Error('expected shares');
    expect(state.shares.searching).toEqual({ few: true });
    const real = Math.round((2 / 14) * 100 / 5) * 5; // the coarse step's share of 2/14
    expect(leftOver(state.shares)).not.toBe(real);
  });
});
