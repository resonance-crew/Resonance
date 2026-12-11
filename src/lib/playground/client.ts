'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import useSWR, { mutate as globalMutate } from 'swr';
import { ApiError, callApi } from '@/lib/db/firestore/client/api';
import { QUESTIONS } from './questions';
import type { AnswerSourceBody, DeviceAnswer, ForYouBody, MyAnswerBody, QuestionListBody, QuestionResultsBody, StoryPageBody } from './types';

/**
 * The playground in the browser (docs/playground/journey.md §5): a signed-out reader's answers stay on this device
 * (localStorage) and are joined to their account when they sign in; a signed-in reader's live on the server only, so
 * a second person signing in on the same device never inherits them. Nothing here is read by any other page.
 */

const ANSWERS_KEY = 'resonance:playground:answers';
const BAND_DAY_KEY = 'resonance:playground:homeBandDay';
/** A question answered this long ago is asked again (journey §7). */
export const ASK_AGAIN_MS = 30 * 24 * 60 * 60_000;

export type LocalAnswers = Record<string, MyAnswerBody>;

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: LocalAnswers } = { raw: null, value: {} };

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(ANSWERS_KEY);
  } catch {
    return null;
  }
}

/** This device's answers (a signed-out reader's), as a stable object between changes. */
export function readLocalAnswers(): LocalAnswers {
  if (typeof window === 'undefined') return cache.value;
  const raw = readRaw();
  if (raw === cache.raw) return cache.value;
  let value: LocalAnswers = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) value = parsed as LocalAnswers;
  } catch {
    value = {};
  }
  cache = { raw, value };
  return value;
}

function writeLocal(next: LocalAnswers) {
  try {
    if (Object.keys(next).length) window.localStorage.setItem(ANSWERS_KEY, JSON.stringify(next));
    else window.localStorage.removeItem(ANSWERS_KEY);
  } catch {
    // Private mode or a full store: the answer still shows for this visit.
  }
  listeners.forEach((l) => l());
}

/** Keep (or change) an answer on this device: the earlier one becomes `previous` unless it is minutes old. */
export function setLocalAnswer(questionId: string, optionId: string | null, now = new Date()) {
  const all = readLocalAnswers();
  const old = all[questionId];
  const quick = old && now.getTime() - Date.parse(old.at) < 10 * 60_000;
  const previous = old ? (quick ? old.previous : { optionId: old.optionId, at: old.at }) : null;
  writeLocal({ ...all, [questionId]: { optionId, at: now.toISOString(), previous, shareStories: false } });
}

export function removeLocalAnswer(questionId: string) {
  const { [questionId]: _gone, ...rest } = readLocalAnswers();
  writeLocal(rest);
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const onStorage = (e: StorageEvent) => e.key === ANSWERS_KEY && onChange();
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onStorage);
  };
}

const EMPTY: LocalAnswers = {};
/** This device's answers, kept in step with every change (this tab's and another's). */
export function useLocalAnswers(): LocalAnswers {
  return useSyncExternalStore(subscribe, readLocalAnswers, () => EMPTY);
}

/** Today as the reader's calendar has it, for 「首頁一天最多出一題」. */
export function todayKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function homeBandShownToday(now = new Date()): boolean {
  try {
    return window.localStorage.getItem(BAND_DAY_KEY) === todayKey(now);
  } catch {
    return false;
  }
}

export function markHomeBandDay(now = new Date()) {
  try {
    window.localStorage.setItem(BAND_DAY_KEY, todayKey(now));
  } catch {
    // Nothing to keep it in: the band may show again today.
  }
}

/**
 * The question due on the home band (journey §3 A, §7): the first unanswered one in the file's order; after all of
 * them, the one answered longest ago if that was at least 30 days back (a re-ask); else none.
 */
export function dueQuestion(answers: Record<string, Pick<MyAnswerBody, 'optionId' | 'at'> | null | undefined>, now = new Date()) {
  const open = QUESTIONS.find((q) => !answers[q.id]);
  if (open) return { id: open.id, again: false as const, previous: null };
  const oldest = QUESTIONS.map((q) => ({ id: q.id, a: answers[q.id]! })).sort((x, y) => Date.parse(x.a.at) - Date.parse(y.a.at))[0];
  if (!oldest || now.getTime() - Date.parse(oldest.a.at) < ASK_AGAIN_MS) return null;
  return { id: oldest.id, again: true as const, previous: oldest.a };
}

/* ───────────── the server ───────────── */

export const questionsKey = (uid: string | null) => (uid ? ['playground:questions', uid] : null);
export const resultsKey = (qid: string, uid: string | null) => ['playground:results', qid, uid ?? ''];

/** The signed-in reader's answers (null while signed out or loading). */
export function useServerAnswers(uid: string | null) {
  return useSWR(questionsKey(uid), () => callApi<QuestionListBody>('/api/playground/questions'), { revalidateOnFocus: false });
}

/** A question's counts and first stories, for whoever reads it. */
export function useQuestionResults(qid: string, uid: string | null, ready: boolean) {
  return useSWR(ready ? resultsKey(qid, uid) : null, () => callApi<QuestionResultsBody>(`/api/playground/questions/${encodeURIComponent(qid)}`), {
    revalidateOnFocus: false,
  });
}

export function useForYou(uid: string | null, enabled: boolean) {
  return useSWR(uid && enabled ? ['playground:forYou', uid] : null, () => callApi<ForYouBody>('/api/playground/for-you'), { revalidateOnFocus: false });
}

export function putAnswer(qid: string, optionId: string | null, source: AnswerSourceBody) {
  return callApi<MyAnswerBody>(`/api/playground/answers/${encodeURIComponent(qid)}`, { method: 'PUT', body: { optionId, source } });
}

export function withdrawAnswer(qid: string) {
  return callApi<null>(`/api/playground/answers/${encodeURIComponent(qid)}`, { method: 'DELETE' });
}

export function setShareStories(qid: string, shareStories: boolean) {
  return callApi<null>(`/api/playground/answers/${encodeURIComponent(qid)}`, { method: 'PATCH', body: { shareStories } });
}

export function storyPage(qid: string, optionId: string, layer: 'same' | 'near', cursor: number) {
  const q = new URLSearchParams({ option: optionId, layer, cursor: String(cursor) });
  return callApi<StoryPageBody>(`/api/playground/questions/${encodeURIComponent(qid)}/stories?${q}`);
}

/** Every SWR entry of the playground for this reader, read again (after an answer, a claim or a withdrawal). */
export function refreshPlayground() {
  return globalMutate((key) => Array.isArray(key) && typeof key[0] === 'string' && key[0].startsWith('playground:'));
}

/**
 * When the reader signs in: this device's answers are sent to their account (only the questions it hasn't answered
 * there; journey §5), then forgotten here. Calls `onJoined(n)` once with how many joined, when any did.
 */
export function usePlaygroundClaim(uid: string | null, onJoined: (n: number) => void) {
  const done = useRef<string | null>(null);
  const joined = useRef(onJoined);
  joined.current = onJoined;
  useEffect(() => {
    if (!uid || done.current === uid) return;
    done.current = uid;
    const local = readLocalAnswers();
    const answers: DeviceAnswer[] = Object.entries(local).map(([questionId, a]) => ({ questionId, optionId: a.optionId, at: a.at }));
    if (!answers.length) return;
    // Claimed once per device: once the server has them they leave it whatever it kept, so they never reach someone
    // else. Not before (the flow test: cleared first, a claim that failed lost them): a failure that may not have
    // reached the server (offline, a 5xx) keeps them for the next sign-in or visit; a 4xx never will succeed, so it
    // clears them too.
    callApi<{ joined: number }>('/api/playground/answers/claim', { method: 'POST', body: { answers } })
      .then(({ joined: n }) => {
        writeLocal({});
        if (n > 0) joined.current(n);
        void refreshPlayground();
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) writeLocal({});
        console.warn('[playground] claim', e);
      });
  }, [uid]);
}

/** A tick that re-reads "now" each minute, for the 「剛剛」 / 「3 天前」 lines. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** Whether the page has hydrated (localStorage is read only after it, so the server's HTML and the first paint agree). */
export function useHydrated(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on;
}

/** A stable callback (the latest function, one identity). */
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args: A) => ref.current(...args), []);
}
