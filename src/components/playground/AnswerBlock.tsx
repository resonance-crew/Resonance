'use client';

import { useLocale, useTranslations } from 'next-intl';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { ToggleSwitch } from '@/components/atoms/ToggleSwitch/ToggleSwitch';
import { Link } from '@/i18n/navigation';
import { SHARES_MIN_ANSWERS, type ShareState } from '@/lib/playground/shares';
import { PenLink } from './PenLink';
import styles from './QuestionPage.module.css';

export interface AnswerBlockProps {
  questionId: string;
  /** Counts (absent while loading: no count line yet). */
  counts?: { state: ShareState; skipped: number };
  skipped: boolean;
  signedIn: boolean;
  /** The reader's option's words (an option, not a skip): the share switch's hint names it. */
  optionWords: string | null;
  shareStories: boolean;
  shareBusy: boolean;
  onShare: () => void;
  onChange: () => void;
  changeRef?: React.Ref<HTMLDivElement>;
  fromSignup: boolean;
}

/**
 * Under the result rows (ui-spec §4.5): how many answered (when shares can't show yet), what a skip or a signed-out
 * answer means, 「把我的故事也放在這裡」 for a signed-in answer, and 「換一個答案」. How many skipped is on the skip row
 * alone (its share slot), never a second time here.
 *
 * 「你是第一個回答的人」 only when it's true (the flow test): signed in, the server counts the reader's own answer, so
 * the first one sees 1 answered, which is theirs; signed out, their answer isn't counted, so with no one else's they
 * read 「還沒有其他人回答」 instead.
 */
export function AnswerBlock({ questionId, counts, skipped, signedIn, optionWords, shareStories, shareBusy, onShare, onChange, changeRef, fromSignup }: AnswerBlockProps) {
  const t = useTranslations('playground');
  const locale = useLocale();
  const answered = counts?.state.kind === 'counting' ? counts.state.answered : 0;
  const answeredOption = !!optionWords && !skipped;
  const countLine = !counts
    ? null
    : counts.state.kind === 'none'
      ? skipped
        ? null
        : signedIn
          ? t('results.first')
          : t('results.noneElse')
      : counts.state.kind === 'counting'
        ? signedIn && answeredOption && answered === 1
          ? t('results.first')
          : t('results.threshold', { n: answered, min: SHARES_MIN_ANSWERS })
        : null;
  const next = `/${locale}/questions/${questionId}`;
  return (
    <div className={styles.answerBlock}>
      {countLine && (
        <div className={styles.countLines}>
          <p className={styles.quiet}>{countLine}</p>
        </div>
      )}
      {skipped && <p className={styles.quiet}>{t('results.youSkipped')}</p>}
      {!signedIn && !skipped && (
        <p className={styles.quiet}>
          {t.rich('results.deviceOnly', {
            signIn: (chunks) => (
              <PenLink inline href={`/signin?next=${encodeURIComponent(next)}`}>
                {chunks}
              </PenLink>
            ),
          })}
        </p>
      )}
      {signedIn && optionWords && (
        <div className={styles.shareRow}>
          <div>
            <p className={styles.shareLabel}>{t('results.share')}</p>
            <p id={`share-hint-${questionId}`} className={styles.shareHint}>
              {t('results.shareHint', { option: optionWords })}
            </p>
          </div>
          <ToggleSwitch checked={shareStories} onChange={onShare} ariaLabel={t('results.share')} describedBy={`share-hint-${questionId}`} disabled={shareBusy} seed={71} />
        </div>
      )}
      <div className={styles.actions} ref={changeRef}>
        <OrganicButton variant="tonal" size="sm" onClick={onChange}>
          {t('results.change')}
        </OrganicButton>
        {fromSignup && (
          <Link href="/home" className={styles.plainLink}>
            <OrganicButton variant="tonal" size="sm">
              {t('q.goHome')}
            </OrganicButton>
          </Link>
        )}
      </div>
    </div>
  );
}
