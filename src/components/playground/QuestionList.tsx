'use client';

import { useTranslations, useLocale } from 'next-intl';
import { FeedSkeleton } from '@/components/atoms/CardSkeleton/CardSkeleton';
import { BandWash, bandHost, useBandPress } from '@/components/atoms/BandWash/BandWash';
import { Icon } from '@/components/atoms/Icon';
import { CardLinkGrid } from '@/components/molecules/CardLinkGrid/CardLinkGrid';
import { PageTitle } from '@/components/molecules/PageShell/PageShell';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/ToastProvider';
import { bellWhen } from '@/components/sections/AppHeader/bellTime';
import { Link } from '@/i18n/navigation';
import { BAND_END_KEY, bandsBelow } from '@/lib/design/listBands';
import { useForYou, useHydrated, useLocalAnswers, useNow, usePlaygroundClaim, useServerAnswers } from '@/lib/playground/client';
import { QUESTIONS, optionOf, wordsIn, type PlaygroundLocale } from '@/lib/playground/questions';
import type { MyAnswerBody } from '@/lib/playground/types';
import { PlaygroundPill } from './PlaygroundPill';
import { playgroundGrid } from './StoryLayer';
import styles from './QuestionList.module.css';

/** 給你的故事 shows at most this many, and only with at least FOR_YOU_MIN. */
const FOR_YOU_SHOWN = 6;
const FOR_YOU_MIN = 3;

/**
 * /questions (ui-spec §3): every question as the bell's banded rows — its number, its words, and what the reader
 * answered — then, signed in with an option chosen, 給你的故事. Everything at the page's content start (one left
 * edge), the list capped at 680.
 */
export function QuestionList() {
  const t = useTranslations('playground');
  const tBell = useTranslations('app.notifications');
  const locale = useLocale() as PlaygroundLocale;
  const { user, loading } = useAuth();
  const uid = user?.id ?? null;
  const hydrated = useHydrated();
  const toast = useToast();
  const now = useNow();
  usePlaygroundClaim(uid, (n) => toast.show({ message: t('toast.claimed', { n }) }));
  const local = useLocalAnswers();
  const server = useServerAnswers(hydrated && !loading ? uid : null);
  const answers: Record<string, MyAnswerBody | null> = {};
  if (hydrated && !loading) {
    if (uid) for (const q of server.data?.questions ?? []) answers[q.id] = q.mine;
    else for (const q of QUESTIONS) answers[q.id] = local[q.id] ?? null;
  }
  const chose = Object.values(answers).some((a) => a && a.optionId !== null);
  const forYou = useForYou(uid, chose);
  const allDone = QUESTIONS.every((q) => answers[q.id]);
  const keys = QUESTIONS.map((q) => `q:${q.id}`);
  const below = bandsBelow(keys, BAND_END_KEY);

  const status = (id: string) => {
    const a = answers[id];
    if (!a) return null;
    const when = bellWhen(new Date(a.at), now, locale, tBell('justNow'));
    if (a.optionId === null) return t('list.skipped', { when });
    const o = optionOf(QUESTIONS.find((q) => q.id === id)!, a.optionId);
    return o ? t('list.answered', { option: wordsIn(o.text, locale), when }) : null;
  };

  const picks = forYou.data?.cards ?? [];
  const grid = playgroundGrid(picks.slice(0, FOR_YOU_SHOWN));
  return (
    <div className={styles.page}>
      <div className={styles.column}>
        <PageTitle
          align="start"
          eyebrow={<PlaygroundPill />}
          subtitle={
            <>
              {t('list.subtitle')}
              <span className={styles.friends}>{t('list.friends')}</span>
            </>
          }
        >
          {t('list.title')}
        </PageTitle>
        <ul className={styles.list} role="list">
          {QUESTIONS.map((q, i) => (
            <li key={q.id} className={styles.item}>
              <QuestionRow
                href={`/questions/${q.id}?from=questions`}
                n={i + 1}
                text={wordsIn(q.text, locale)}
                status={status(q.id)}
                band={{ top: keys[i], bottom: below[i] }}
              />
            </li>
          ))}
        </ul>
        {allDone && <p className={styles.allDone}>{t('list.allDone', { total: QUESTIONS.length })}</p>}
      </div>

      {uid && chose && !forYou.error && (forYou.isLoading || picks.length >= FOR_YOU_MIN) && (
        <section className={styles.forYou} aria-labelledby="for-you">
          <h2 id="for-you" className={styles.forYouHeading}>
            {t('list.forYou')}
          </h2>
          {forYou.isLoading ? <FeedSkeleton count={3} /> : <CardLinkGrid cards={grid.cards} authors={grid.authors} seamTop={false} />}
        </section>
      )}
    </div>
  );
}

function QuestionRow({ href, n, text, status, band }: { href: string; n: number; text: string; status: string | null; band: { top: string; bottom: string } }) {
  const press = useBandPress();
  return (
    <Link href={href} className={`${styles.row} ${bandHost}`} {...press}>
      <BandWash topKey={band.top} bottomKey={band.bottom} className={styles.band} />
      <span className={styles.rowInner}>
        <span className={styles.n} aria-hidden>
          {n}
        </span>
        <span className={styles.text}>
          <span className={styles.qText}>{text}</span>
          {status && <span className={styles.status}>{status}</span>}
        </span>
        <span className={styles.arrow} aria-hidden>
          <Icon name="arrow-right" size={16} />
        </span>
      </span>
    </Link>
  );
}
