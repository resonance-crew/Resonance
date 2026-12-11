'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Icon } from '@/components/atoms/Icon';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { Link } from '@/i18n/navigation';
import { wordsIn, type PlaygroundOption } from '@/lib/playground/questions';
import styles from './WriteFromOption.module.css';

/**
 * The write block (ui-spec §5.4): the option's prompt (引子) in the story's serif, and the page's one solid button,
 * 「寫下你的」, into the writer with the question and option (signed out, the middleware sends them to sign in and
 * back). `empty`: no one has put a story under the option yet — said just above the prompt (the critique's Must 3).
 */
export function WriteFromOption({ questionId, option, empty = false }: { questionId: string; option: PlaygroundOption; empty?: boolean }) {
  const t = useTranslations('playground');
  const locale = useLocale();
  const href = `/write?question=${encodeURIComponent(questionId)}&option=${encodeURIComponent(option.id)}`;
  return (
    <div className={styles.block}>
      {empty && <p className={styles.empty}>{t('stories.emptySame')}</p>}
      <p className={styles.prompt} lang={locale}>
        {wordsIn(option.prompt, locale)}
      </p>
      <Link href={href} className={styles.link}>
        <OrganicButton variant="solid" size="sm">
          <Icon name="pen" size={16} />
          {t('write.cta')}
        </OrganicButton>
      </Link>
    </div>
  );
}
