'use client';

import { useLocale, useTranslations } from 'next-intl';
import { questionById, wordsIn } from '@/lib/playground/questions';
import { PenLink } from './PenLink';
import styles from './CardQuestionLine.module.css';

/**
 * The card page's line over the title (ui-spec §6): 「回答「question」」, to the question's page. The option is never
 * named here (a reader sees it on the question's page, if its author let the card stand there).
 */
export function CardQuestionLine({ questionId }: { questionId: string }) {
  const t = useTranslations('playground.card');
  const locale = useLocale();
  const q = questionById(questionId);
  if (!q) return null;
  return (
    <p className={styles.line}>
      <PenLink href={`/questions/${encodeURIComponent(q.id)}`}>{t('answering', { question: wordsIn(q.text, locale) })}</PenLink>
    </p>
  );
}
