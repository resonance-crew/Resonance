'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { BareIconButton } from '@/components/atoms/BareIconButton/BareIconButton';
import { optionOf, questionById, wordsIn } from '@/lib/playground/questions';
import type { WriteFrom } from '@/lib/playground/writeFrom';
import styles from './QuestionLine.module.css';

/** How long the line takes to fold away after its ✕ (none under reduced motion). */
const FOLD_MS = 150;

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * The writer's line over the title (ui-spec §7.1): 「從「question」寫起 · option」, in the trashed line's place and
 * spacing, with an ✕ that drops it (`onRemove`: the placeholder and the address go back to a plain writer's). When
 * `from` turns null the line folds away (rows 1fr → 0fr, fading, 150 ms) and is gone.
 */
export function QuestionLine({ from, onRemove }: { from: WriteFrom | null; onRemove: () => void }) {
  const t = useTranslations('playground.write');
  const locale = useLocale();
  // What it says while it folds, after `from` is gone.
  const [shown, setShown] = useState<WriteFrom | null>(from);
  useEffect(() => {
    if (from) {
      setShown(from);
      return;
    }
    const id = window.setTimeout(() => setShown(null), reducedMotion() ? 0 : FOLD_MS);
    return () => window.clearTimeout(id);
  }, [from]);

  if (!shown) return null;
  const q = questionById(shown.questionId);
  if (!q) return null;
  const question = wordsIn(q.text, locale);
  const option = shown.optionId ? optionOf(q, shown.optionId) : undefined;
  return (
    <div className={styles.fold} data-closing={from ? undefined : ''}>
      <div className={styles.clip}>
        <div className={styles.line}>
          <span className={styles.words}>
            {option ? t('line', { question, option: wordsIn(option.text, locale) }) : t('lineQuestion', { question })}
          </span>
          <BareIconButton icon="close" iconSize={16} label={t('remove')} onClick={onRemove} disabled={!from} seed={53} />
        </div>
      </div>
    </div>
  );
}
