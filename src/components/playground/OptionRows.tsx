'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { BandRule, BandWash, bandHost, useBandPress } from '@/components/atoms/BandWash/BandWash';
import { BAND_END_KEY, bandsBelow } from '@/lib/design/listBands';
import { useElementSize } from '@/lib/hooks/useElementSize';
import { SKIP_WORDS, wordsIn, type PlaygroundLocale, type PlaygroundQuestion } from '@/lib/playground/questions';
import type { OptionShare, ShareState } from '@/lib/playground/shares';
import { ProportionMark } from './ProportionMark';
import styles from './OptionRows.module.css';

/** The skip row's id among the rows (an answer's `optionId` is null for it). */
export const SKIP = '__skip';

export type RowsMode = 'answer' | 'results' | 'reanswer';

export interface OptionRowsProps {
  question: PlaygroundQuestion;
  locale: PlaygroundLocale;
  /** The question's heading: the group's name, with the hint (`q.groupLabel`) as its description. */
  labelledBy: string;
  mode: RowsMode;
  /** The reader's answer: an option id, SKIP, or null for none yet. */
  mine: string | null;
  /** Results mode: what may be said of the counts; absent while they load (the rows show their words alone). */
  results?: { state: ShareState; skipped: number };
  /** Results mode, the reader's own row: 「上次你選了…」 when there was an earlier answer. */
  previousLine?: string | null;
  /** Answer and re-answer modes: a row was tapped (null: skip). */
  onAnswer?: (optionId: string | null) => void;
  /** Results mode: a row was tapped — that option's stories (null: the skipper's, the top of the stories). */
  onJump?: (optionId: string | null) => void;
  /** An answer is on its way: every row holds still (one answer per open). */
  busy?: boolean;
}

const shareText = (share: OptionShare | undefined, few: string) => (!share ? '' : 'few' in share ? few : `${share.pct}%`);

/**
 * A question's options as banded rows (ui-spec §2.4, §4.4): one quiet tap answers, skip is a row like the others. The
 * rows of 「選一段」 (TapPassages): words only, nothing drawn at rest, a hover's 6 % and a press's 12 % wash; the
 * reader's own row holds the 12 % wash alone — no weight change, no check, so the words never reflow (the critique's
 * Must 4). In results mode each row grows its share and a pen line under the same words, and a tap jumps to that
 * option's stories. Buttons in a group, never radios: an arrow key never answers.
 */
export function OptionRows({ question, locale, labelledBy, mode, mine, results, previousLine, onAnswer, onJump, busy }: OptionRowsProps) {
  const t = useTranslations('playground');
  const ids = [...question.options.map((o) => o.id), SKIP];
  const keys = ids.map((id) => `opt:${question.id}:${id === SKIP ? 'skip' : id}`);
  const below = bandsBelow(keys, BAND_END_KEY);
  const shares = results?.state.kind === 'shares' ? results.state.shares : null;
  const hintId = `${labelledBy}-hint`;
  return (
    <div role="group" aria-labelledby={labelledBy} aria-describedby={mode === 'results' ? undefined : hintId} className={styles.group} data-mode={mode}>
      <span id={hintId} className={styles.srOnly}>
        {t('q.groupLabel')}
      </span>
      <ul className={styles.list} role="list">
        {ids.map((id, i) => {
          const skip = id === SKIP;
          const words = skip ? wordsIn(SKIP_WORDS, locale) : wordsIn(question.options.find((o) => o.id === id)!.text, locale);
          const isMine = mine === id;
          const share = skip ? undefined : shares?.[id];
          const slot = skip
            ? results && results.skipped > 0
              ? t('results.skipCount', { n: results.skipped })
              : ''
            : shareText(share, t('results.few'));
          return (
            <li key={id} className={skip ? `${styles.item} ${styles.skipItem}` : styles.item}>
              {i > 0 && <BandRule curveKey={keys[i]} className={styles.rule} />}
              <Row
                id={id}
                index={i}
                words={words}
                mode={mode}
                mine={isMine}
                busy={!!busy}
                band={{ top: keys[i], bottom: below[i] }}
                slot={mode === 'results' ? slot : ''}
                share={mode === 'results' ? share : undefined}
                previousLine={mode === 'results' && isMine ? previousLine ?? null : null}
                label={
                  mode === 'results'
                    ? isMine
                      ? slot
                        ? t('results.rowLabelMine', { option: words, share: slot })
                        : t('results.rowLabelMineBare', { option: words })
                      : slot
                        ? t('results.rowLabel', { option: words, share: slot })
                        : words
                    : undefined
                }
                onPress={() => {
                  const optionId = skip ? null : id;
                  if (mode === 'results') onJump?.(optionId);
                  else if (!busy) onAnswer?.(optionId);
                }}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Row({
  id,
  index,
  words,
  mode,
  mine,
  busy,
  band,
  slot,
  share,
  previousLine,
  label,
  onPress,
}: {
  id: string;
  index: number;
  words: string;
  mode: RowsMode;
  mine: boolean;
  busy: boolean;
  band: { top: string; bottom: string };
  slot: string;
  share: OptionShare | undefined;
  previousLine: string | null;
  label: string | undefined;
  onPress: () => void;
}) {
  const press = useBandPress();
  const inner = useRef<HTMLSpanElement>(null);
  const { w } = useElementSize(inner);
  const track = Math.max(0, Math.min(320, w - 60));
  const results = mode === 'results';
  const extra = results && (share !== undefined || previousLine);
  return (
    <button
      type="button"
      className={`${styles.row} ${bandHost}`}
      data-option={id}
      data-mine={mine || undefined}
      aria-pressed={results ? undefined : mine}
      aria-disabled={!results && busy ? true : undefined}
      aria-label={label}
      onClick={onPress}
      {...press}
      {...(mine ? { 'data-band-pressed': '' } : {})}
    >
      <BandWash topKey={band.top} bottomKey={band.bottom} className={styles.band} />
      <span ref={inner} className={styles.rowInner}>
        <span className={styles.words}>{words}</span>
        {results && (
          <span className={styles.share} data-mine={mine || undefined} aria-hidden>
            {slot}
          </span>
        )}
        {extra && (
          <span className={styles.extra} aria-hidden>
            <span className={styles.extraInner}>
              {share !== undefined && <ProportionMark share={share} mine={mine} optionId={id} track={track} index={index} />}
              {previousLine && <span className={styles.previous}>{previousLine}</span>}
            </span>
          </span>
        )}
      </span>
    </button>
  );
}
