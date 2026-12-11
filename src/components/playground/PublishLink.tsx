'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Icon } from '@/components/atoms/Icon';
import { ToggleSwitch } from '@/components/atoms/ToggleSwitch/ToggleSwitch';
import { optionOf, questionById, wordsIn } from '@/lib/playground/questions';
import type { Visibility } from '@/lib/db/types';
import type { WriteFromState } from '@/lib/playground/writeFrom';
import styles from './PublishLink.module.css';

/**
 * The publish step's line for a card written from an option (ui-spec §7.2), after 卡片類型: a public, named card
 * says it will show under the option, with a switch (on by default) to keep it a plain card; an anonymous or
 * private one says such cards aren't placed under an option (its link is still written: counted, never listed).
 * Nothing for a card for connections only (named, but not public: neither line is true of it) or written from the
 * question alone (no option to show under).
 */
export function PublishLink({ from, visibility, anonymous }: { from: WriteFromState; visibility: Visibility; anonymous: boolean }) {
  const t = useTranslations('playground.publish');
  const locale = useLocale();
  const q = questionById(from.questionId);
  const option = q && from.optionId ? optionOf(q, from.optionId) : undefined;
  if (!option) return null;

  if (visibility === 'public' && !anonymous) {
    const words = t('link', { option: wordsIn(option.text, locale) });
    return (
      <div className={styles.row}>
        <p className={styles.line}>
          <Icon name="note" size={14} color="var(--color-terracotta)" />
          <span>{words}</span>
        </p>
        <ToggleSwitch checked={from.listed} onChange={() => from.setListed(!from.listed)} ariaLabel={words} seed={83} />
      </div>
    );
  }
  if (visibility === 'connections') return null;
  return (
    <p className={styles.line}>
      <Icon name="note" size={14} color="var(--color-terracotta)" />
      <span>{t('notListed')}</span>
    </p>
  );
}
