'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { GrainOverlay } from '@/components/atoms/GrainOverlay/GrainOverlay';
import { HandDrawnBorder } from '@/components/atoms/HandDrawnBorder/HandDrawnBorder';
import { ShapeGrain } from '@/components/atoms/ShapeGrain/ShapeGrain';
import { PASSAGE_CHOSEN_MS, reducedMotion } from '@/components/molecules/CardDetail/tapMotion';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/ToastProvider';
import { bellWhen } from '@/components/sections/AppHeader/bellTime';
import { useRouter } from '@/i18n/navigation';
import { STORY_GRAIN } from '@/lib/design/grain';
import { wobRect } from '@/lib/design/wobRect';
import { useElementSize } from '@/lib/hooks/useElementSize';
import {
  dueQuestion,
  homeBandShownToday,
  markHomeBandDay,
  putAnswer,
  refreshPlayground,
  setLocalAnswer,
  useHydrated,
  useLocalAnswers,
  usePlaygroundClaim,
  useServerAnswers,
} from '@/lib/playground/client';
import { optionOf, questionById, wordsIn, type PlaygroundLocale } from '@/lib/playground/questions';
import type { MyAnswerBody } from '@/lib/playground/types';
import { OptionRows, SKIP } from './OptionRows';
import { PenLink } from './PenLink';
import styles from './QuestionBand.module.css';

/** In view this long, the band counts as seen for the day (the owner's call 1, the critique's default). */
const SEEN_MS = 1000;
const R = 22;

/**
 * The home feed's question of the day (ui-spec §2): the first unanswered question (or, after all six, one answered a
 * month ago), at most once a day — it counts as shown once it has been in view for a second, answered or not
 * (「首頁一天最多出一題」). It never pushes the feed down under the reader: decided after the first cards showed and
 * the page already scrolled, it isn't shown this visit. A phone's band, a wider window's borderless card. One tap
 * answers and opens the question's page in results mode.
 */
export function QuestionBand({ feedShown, onShown }: { feedShown: boolean; onShown: (shown: boolean) => void }) {
  const t = useTranslations('playground');
  const tBell = useTranslations('app.notifications');
  const locale = useLocale() as PlaygroundLocale;
  const router = useRouter();
  const toast = useToast();
  const { user, loading } = useAuth();
  const uid = user?.id ?? null;
  const hydrated = useHydrated();
  usePlaygroundClaim(uid, (n) => toast.show({ message: t('toast.claimed', { n }) }));
  const local = useLocalAnswers();
  const server = useServerAnswers(hydrated && !loading ? uid : null);
  const [decision, setDecision] = useState<{ id: string; again: boolean; previous: Pick<MyAnswerBody, 'optionId' | 'at'> | null; late: boolean } | null | undefined>(undefined);
  const [pending, setPending] = useState<string | null>(null);
  const feedShownRef = useRef(feedShown);
  feedShownRef.current = feedShown;

  // Decide once a visit, when the reader's answers are known.
  useEffect(() => {
    if (decision !== undefined || !hydrated || loading) return;
    if (uid && !server.data) {
      if (server.error) setDecision(null);
      return;
    }
    if (homeBandShownToday()) return setDecision(null);
    const answers: Record<string, Pick<MyAnswerBody, 'optionId' | 'at'> | null> = {};
    if (uid) for (const q of server.data!.questions) answers[q.id] = q.mine;
    else Object.assign(answers, local);
    const due = dueQuestion(answers);
    if (!due) return setDecision(null);
    const late = feedShownRef.current;
    if (late && window.scrollY > 4) return setDecision(null);
    setDecision({ ...due, late });
  }, [decision, hydrated, loading, uid, server.data, server.error, local]);

  const shown = !!decision;
  useEffect(() => onShown(shown), [shown, onShown]);

  // Seen for a second: the day's band has been shown.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!shown || !el || typeof IntersectionObserver === 'undefined') return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        window.clearTimeout(timer);
        if (entry.isIntersecting) timer = window.setTimeout(() => markHomeBandDay(), SEEN_MS);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [shown]);

  const { w, h } = useElementSize(ref, 0, 0, [shown]);
  const shape = useMemo(
    () => (w > 0 && h > 0 ? wobRect(w, h, R, 7, Math.min(w, h) * 0.025, { segmentsH: [3, 4], segmentsV: [2, 3], curve: 0.55, cornerJitter: 0.7, cornerOffset: 4 }) : ''),
    [w, h],
  );

  if (!decision) return null;
  const question = questionById(decision.id);
  if (!question) return null;
  const headingId = `home-q-${question.id}`;
  const prev = decision.previous;
  const prevLine = prev
    ? prev.optionId === null
      ? t('results.previousSkipped', { when: bellWhen(new Date(prev.at), new Date(), locale, tBell('justNow')) })
      : t('results.previous', {
          option: wordsIn(optionOf(question, prev.optionId)?.text ?? { 'zh-TW': '', en: '' }, locale),
          when: bellWhen(new Date(prev.at), new Date(), locale, tBell('justNow')),
        })
    : null;

  const answer = async (optionId: string | null) => {
    if (pending !== null) return;
    setPending(optionId ?? SKIP);
    markHomeBandDay();
    const hold = new Promise((r) => window.setTimeout(r, reducedMotion() ? 0 : PASSAGE_CHOSEN_MS));
    try {
      if (uid) await putAnswer(question.id, optionId, 'home');
      else setLocalAnswer(question.id, optionId);
      await hold;
      void refreshPlayground();
      router.push(`/questions/${question.id}?from=home`);
    } catch {
      toast.show({ message: t('toast.answerFailed') });
      setPending(null);
    }
  };

  return (
    <section ref={ref} className={styles.band} aria-labelledby={headingId} data-late={decision.late || undefined}>
      <span className={styles.phonePaper} aria-hidden>
        <GrainOverlay still opacity={STORY_GRAIN.band} />
      </span>
      <span
        className={`${styles.cardPaper} res-shape-stand-in`}
        aria-hidden
        data-shape-pending={shape ? undefined : ''}
        style={{ '--shape-fill': 'var(--bubble-theirs)', '--shape-radius': `${R}px` } as CSSProperties}
      >
        {shape && (
          <>
            <HandDrawnBorder w={w} h={h} R={R} seed={7} fillColor="var(--bubble-theirs)" strokeColor="transparent" strokeWidth={0} d={shape} />
            <ShapeGrain w={w} h={h} d={shape} seed={7} opacity={STORY_GRAIN.paper} frequency={0.85} />
          </>
        )}
      </span>
      <div className={styles.inner}>
        <div className={styles.lead}>
          <p className={styles.eyebrow}>{decision.again ? t('home.again') : t('home.eyebrow')}</p>
          <h2 id={headingId} className={styles.question} lang={locale}>
            {wordsIn(question.text, locale)}
          </h2>
          {decision.again && prevLine && <p className={styles.prev}>{prevLine}</p>}
          <div className={styles.allWide}>
            <PenLink href="/questions">{t('home.all')}</PenLink>
          </div>
        </div>
        <div className={styles.rows}>
          <OptionRows question={question} locale={locale} labelledBy={headingId} mode="answer" mine={pending} busy={pending !== null} onAnswer={answer} />
          <div className={styles.allNarrow}>
            <PenLink href="/questions">{t('home.all')}</PenLink>
          </div>
        </div>
      </div>
    </section>
  );
}
