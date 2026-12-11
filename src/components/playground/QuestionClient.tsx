'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { PASSAGE_CHOSEN_MS, reducedMotion } from '@/components/molecules/CardDetail/tapMotion';
import { ConfirmModal } from '@/components/molecules/ConfirmModal/ConfirmModal';
import { LoadError } from '@/components/molecules/LoadError/LoadError';
import { useAuth } from '@/components/providers/AuthProvider';
import { useToast } from '@/components/providers/ToastProvider';
import { bellWhen } from '@/components/sections/AppHeader/bellTime';
import { Link } from '@/i18n/navigation';
import {
  putAnswer,
  readLocalAnswers,
  removeLocalAnswer,
  setLocalAnswer,
  setShareStories,
  useHydrated,
  useLocalAnswers,
  useNow,
  usePlaygroundClaim,
  useQuestionResults,
  withdrawAnswer,
} from '@/lib/playground/client';
import { QUESTIONS, optionOf, positionOf, questionById, wordsIn, type PlaygroundLocale } from '@/lib/playground/questions';
import { answerSource } from '@/lib/playground/source';
import type { MyAnswerBody } from '@/lib/playground/types';
import { AnswerBlock } from './AnswerBlock';
import { OptionRows, SKIP, type RowsMode } from './OptionRows';
import { OtherOption, StoriesLoading, YourOption, hasStories, shareLabel } from './OptionStories';
import { PenLink } from './PenLink';
import styles from './QuestionPage.module.css';

/**
 * One question's page (ui-spec §4, docs/playground/journey.md §4): answer mode (the rows, nothing else), then, after
 * one tap, results mode — the rows grow their shares, the answer block, and the stories: the reader's option first,
 * then the others (a skipper sees every option alike). A signed-out reader's answer stays on this device.
 */
export function QuestionClient({ questionId, from }: { questionId: string; from: string | null }) {
  const t = useTranslations('playground');
  const tBell = useTranslations('app.notifications');
  const locale = useLocale() as PlaygroundLocale;
  const question = questionById(questionId)!;
  const { user, loading: authLoading } = useAuth();
  const uid = user?.id ?? null;
  const hydrated = useHydrated();
  const toast = useToast();
  const now = useNow();
  usePlaygroundClaim(uid, (n) => toast.show({ message: t('toast.claimed', { n }) }));
  const local = useLocalAnswers();
  const ready = hydrated && !authLoading;
  const { data, error, mutate } = useQuestionResults(questionId, uid, ready);

  // The reader's answer: what this visit wrote, else the server's (signed in) or this device's (signed out).
  const [override, setOverride] = useState<MyAnswerBody | null | undefined>(undefined);
  const mine: MyAnswerBody | null = override !== undefined ? override : !ready ? null : uid ? (data?.mine ?? null) : (local[questionId] ?? null);
  const known = ready && (!uid || data !== undefined || !!error || override !== undefined);
  const [modeState, setMode] = useState<RowsMode | null>(null);
  const mode: RowsMode = modeState ?? (mine ? 'results' : 'answer');
  const [pending, setPending] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [confirming, setConfirming] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const rowsRef = useRef<HTMLDivElement>(null);
  const changeRef = useRef<HTMLDivElement>(null);
  const storiesRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);

  const fromSignup = from === 'signup';
  const mineRow = mine ? (mine.optionId ?? SKIP) : null;
  const shownRow = pending ?? mineRow;
  const headingId = `q-${questionId}`;

  // After a mode change, focus where the spec says (§10): the chosen row, the first row, or 「換一個答案」.
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    const el =
      target === 'change'
        ? changeRef.current?.querySelector<HTMLElement>('button')
        : (rowsRef.current?.querySelector<HTMLElement>(target === 'first' ? '[data-option]' : `[data-option="${target}"]`) ?? null);
    el?.focus({ preventScroll: true });
  }, [mode, mine]);

  const answer = async (optionId: string | null) => {
    if (pending !== null) return;
    const row = optionId ?? SKIP;
    setPending(row);
    const words = optionId ? wordsIn(optionOf(question, optionId)!.text, locale) : '';
    setLive(optionId ? t('live.answered', { option: words }) : t('live.skipped'));
    const hold = new Promise((r) => window.setTimeout(r, reducedMotion() ? 0 : PASSAGE_CHOSEN_MS));
    try {
      let next: MyAnswerBody;
      if (uid) {
        next = await putAnswer(questionId, optionId, answerSource(from, document.referrer, window.location.origin));
      } else {
        setLocalAnswer(questionId, optionId);
        next = readLocalAnswers()[questionId] ?? { optionId, at: new Date().toISOString(), previous: null, shareStories: false };
      }
      await hold;
      focusNext.current = row;
      setOverride(next);
      setMode('results');
      mutate().catch(() => undefined);
    } catch {
      toast.show({ message: t('toast.answerFailed') });
      setLive('');
    } finally {
      setPending(null);
    }
  };

  const toggleShare = async () => {
    if (!mine || mine.optionId === null || shareBusy) return;
    const on = !mine.shareStories;
    setShareBusy(true);
    setOverride({ ...mine, shareStories: on });
    try {
      await setShareStories(questionId, on);
    } catch {
      setOverride({ ...mine, shareStories: !on });
      toast.show({ message: t('toast.shareFailed') });
    } finally {
      setShareBusy(false);
    }
  };

  const withdraw = async () => {
    if (!uid) {
      removeLocalAnswer(questionId);
      focusNext.current = 'first';
      setOverride(null);
      setMode('answer');
      toast.show({ message: t('toast.withdrawn') });
      return;
    }
    setWithdrawing(true);
    try {
      await withdrawAnswer(questionId);
      setConfirming(false);
      focusNext.current = 'first';
      setOverride(null);
      setMode('answer');
      toast.show({ message: t('toast.withdrawn') });
      mutate().catch(() => undefined);
    } catch {
      toast.show({ message: t('toast.shareFailed') });
    } finally {
      setWithdrawing(false);
    }
  };

  const jump = (optionId: string | null) => {
    if (optionId && optionId !== mine?.optionId) setExpanded((e) => ({ ...e, [optionId]: true }));
    window.requestAnimationFrame(() => {
      const target = optionId ? document.getElementById(`o-${optionId}`) : storiesRef.current;
      target?.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth', block: 'start' });
      const heading = optionId ? document.getElementById(`o-${optionId}-h`) : storiesRef.current?.querySelector<HTMLElement>('h2');
      heading?.focus({ preventScroll: true });
    });
  };

  const previousLine = useMemo(() => {
    const p = mine?.previous;
    if (!p) return null;
    const when = bellWhen(new Date(p.at), now, locale, tBell('justNow'));
    if (p.optionId === null) return t('results.previousSkipped', { when });
    const o = optionOf(question, p.optionId);
    return o ? t('results.previous', { option: wordsIn(o.text, locale), when }) : null;
  }, [mine, now, locale, question, t, tBell]);

  const counts = data ? { state: data.state, skipped: data.skipped } : undefined;
  const skipped = mine?.optionId === null;
  const myOption = mine?.optionId ? optionOf(question, mine.optionId) : undefined;
  const storiesOf = (id: string) => data?.options.find((o) => o.optionId === id);
  const sharesOf = (id: string) => (data?.state.kind === 'shares' ? data.state.shares[id] : undefined);
  const allEmpty = !!data && data.options.every((o) => !hasStories(o));
  // The question after this one in the series, none after the last: the page's way on to the rest (besides the list).
  const nextQuestion = QUESTIONS[positionOf(questionId)];

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <header className={styles.head}>
          <p className={styles.eyebrow}>{fromSignup ? t('q.signupEyebrow') : t('q.position', { n: positionOf(questionId), total: QUESTIONS.length })}</p>
          <h1 id={headingId} className={styles.question} lang={locale}>
            {wordsIn(question.text, locale)}
          </h1>
        </header>

        <div className={styles.answerCol} ref={rowsRef}>
          <OptionRows
            question={question}
            locale={locale}
            labelledBy={headingId}
            mode={mode}
            mine={shownRow}
            results={mode === 'results' ? counts : undefined}
            previousLine={previousLine}
            busy={pending !== null || !known}
            onAnswer={answer}
            onJump={jump}
          />

          {mode === 'results' && mine && (
            <AnswerBlock
              questionId={questionId}
              counts={counts}
              skipped={skipped}
              signedIn={!!uid}
              optionWords={myOption ? wordsIn(myOption.text, locale) : null}
              shareStories={mine.shareStories}
              shareBusy={shareBusy}
              onShare={toggleShare}
              onChange={() => {
                focusNext.current = mineRow;
                setMode('reanswer');
              }}
              changeRef={changeRef}
              fromSignup={fromSignup}
            />
          )}

          {mode === 'reanswer' && (
            <div className={styles.reanswerFoot}>
              {mine ? (
                <OrganicButton variant="quiet" size="sm" onClick={() => (uid ? setConfirming(true) : void withdraw())}>
                  {t('results.withdraw')}
                </OrganicButton>
              ) : (
                <span />
              )}
              <OrganicButton
                variant="tonal"
                size="sm"
                onClick={() => {
                  focusNext.current = 'change';
                  setMode('results');
                }}
              >
                {t('results.keep')}
              </OrganicButton>
            </div>
          )}

          {mode === 'answer' && fromSignup && (
            <div className={styles.answerFoot}>
              <Link href="/home" className={styles.plainLink}>
                <OrganicButton variant="tonal" size="sm">
                  {t('q.goHome')}
                </OrganicButton>
              </Link>
            </div>
          )}
        </div>
      </div>

      {mode === 'results' && mine && (
        <div className={styles.stories} ref={storiesRef} tabIndex={-1}>
          {error && !data ? (
            <LoadError onRetry={() => void mutate()} />
          ) : !data ? (
            <StoriesLoading
              option={myOption}
              others={question.options.filter((o) => o.id !== myOption?.id)}
              othersHeadingId={`${headingId}-others`}
              othersHeading={skipped ? t('stories.every') : t('stories.others')}
            />
          ) : (
            <>
              {myOption && <YourOption questionId={questionId} option={myOption} stories={storiesOf(myOption.id)!} />}
              {allEmpty ? (
                <div className={styles.emptyAll}>
                  <p className={styles.quietBlock}>{t('stories.emptyAll')}</p>
                  <Link href="/home" className={styles.plainLink}>
                    <OrganicButton variant="tonal" size="sm">
                      {t('stories.goHome')}
                    </OrganicButton>
                  </Link>
                </div>
              ) : (
                <section className={styles.others} aria-labelledby={`${headingId}-others`}>
                  <h2 id={`${headingId}-others`} tabIndex={-1} className={styles.othersHeading}>
                    {skipped ? t('stories.every') : t('stories.others')}
                  </h2>
                  {question.options
                    .filter((o) => o.id !== myOption?.id)
                    .map((o) => (
                      <OtherOption
                        key={o.id}
                        questionId={questionId}
                        option={o}
                        stories={storiesOf(o.id)}
                        share={shareLabel(sharesOf(o.id), t('results.few'))}
                        expanded={!!expanded[o.id]}
                        onExpand={() => setExpanded((e) => ({ ...e, [o.id]: true }))}
                        withWrite={skipped}
                      />
                    ))}
                </section>
              )}
            </>
          )}
        </div>
      )}

      {!fromSignup && (
        <nav className={styles.questionNav} aria-label={t('q.nav')}>
          <PenLink href="/questions">{t('home.all')}</PenLink>
          {nextQuestion && (
            <PenLink href={`/questions/${encodeURIComponent(nextQuestion.id)}?from=questions`} className={styles.nextLink}>
              {t('q.next', { question: wordsIn(nextQuestion.text, locale) })}
            </PenLink>
          )}
        </nav>
      )}

      {fromSignup && mode === 'results' && (
        <footer className={styles.pageFoot}>
          <Link href="/home" className={styles.plainLink}>
            <OrganicButton variant="tonal" size="sm">
              {t('q.goHome')}
            </OrganicButton>
          </Link>
        </footer>
      )}

      <p className={styles.srOnly} aria-live="polite">
        {live}
      </p>

      <ConfirmModal
        open={confirming}
        title={t('withdraw.title')}
        body={t('withdraw.body')}
        cancelLabel={t('withdraw.cancel')}
        confirmLabel={t('withdraw.confirm')}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void withdraw()}
        busy={withdrawing}
        destructive
      />
    </div>
  );
}
