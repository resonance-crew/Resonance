'use client';

import { useMemo, type CSSProperties } from 'react';
import { INK } from '@/lib/design/strokes';
import { penWave } from '@/lib/design/wavyPath';
import type { OptionShare } from '@/lib/playground/shares';
import styles from './ProportionMark.module.css';

/** The shortest line a share under 2 % draws, so its dot has something to sit on. */
const STUB = 6;
/** The dot stands this far past the line's end (FeedEnd's: 5 of air, then its radius). */
const DOT_PAST = 6.6;

/** A short hash of an option's id: its line's seed, so each option draws its own hand every time. */
export function seedOf(id: string): number {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 9973;
}

export interface ProportionMarkProps {
  share: OptionShare;
  /** The reader's own option: the link wave's ink and the terracotta dot; the others FeedEnd's quiet pen. */
  mine: boolean;
  optionId: string;
  /** The longest line (100 %), in px. */
  track: number;
  /** The row's place: each row starts its line 60 ms after the one above (ui-spec §4.4). */
  index: number;
}

/**
 * A share as a calm pen line with a dot (ui-spec §4.4 line 2): the feed's end mark at the share's length, no bar, no
 * colour per option. It draws itself once when it mounts (CSS; none under reduced motion); 「少數」 is the dot alone,
 * and nothing (0 %) draws nothing.
 */
export function ProportionMark({ share, mine, optionId, track, index }: ProportionMarkProps) {
  const len = 'few' in share ? 0 : share.pct <= 0 ? -1 : Math.max(STUB, Math.round((share.pct / 100) * track));
  const d = useMemo(() => (len > 0 ? penWave(len, seedOf(optionId), 1.2, 4.5) : ''), [len, optionId]);
  if (len < 0 || track <= 0) return <span className={styles.none} aria-hidden />;
  const w = len > 0 ? len + DOT_PAST + 2 : 4;
  return (
    <svg
      className={styles.mark}
      data-mine={mine || undefined}
      width={w}
      height={8}
      viewBox={`0 -4 ${w} 8`}
      aria-hidden
      style={{ '--mark-i': index } as CSSProperties}
    >
      {d && <path d={d} pathLength={1} className={styles.line} strokeWidth={INK} />}
      <circle cx={len > 0 ? len + DOT_PAST : 1.6} cy={0} r={1.6} className={styles.dot} />
    </svg>
  );
}
