import { Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/db/firestore/admin';
import {
  PLAYGROUND_ANSWERS,
  PLAYGROUND_CARD_LINKS,
  answerDocId,
  type AnswerSource,
  type PlaygroundStore,
  type StoredAnswer,
  type StoredCardLink,
} from '@/server/ports/playground';
import type { AdminDb } from './db';
import { toDate } from './mapper';

const optionOf = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function readAnswer(d: DocumentData): StoredAnswer {
  return {
    uid: String(d.uid ?? ''),
    questionId: String(d.questionId ?? ''),
    optionId: optionOf(d.optionId),
    at: toDate(d.at),
    firstAt: toDate(d.firstAt ?? d.at),
    history: Array.isArray(d.history) ? d.history.map((h: DocumentData) => ({ optionId: optionOf(h?.optionId), at: toDate(h?.at) })) : [],
    shareStories: d.shareStories === true,
    source: (typeof d.source === 'string' ? d.source : 'questions') as AnswerSource,
    setVersion: typeof d.setVersion === 'number' ? d.setVersion : 1,
  };
}

function readLink(d: DocumentData): StoredCardLink {
  return {
    cardId: String(d.cardId ?? ''),
    authorId: String(d.authorId ?? ''),
    questionId: String(d.questionId ?? ''),
    optionId: optionOf(d.optionId),
    at: toDate(d.at),
  };
}

const byLatest = <T extends { at: Date }>(a: T, b: T) => b.at.getTime() - a.at.getTime();

/**
 * The playground's store on Firestore (ports/playground.ts). Every query is equality only, so it needs no composite
 * index (Firestore merges the single-field ones), and nothing new is deployed for it; the few rows a friend group
 * writes are sorted here.
 */
export function firestorePlaygroundStore(db: AdminDb): PlaygroundStore {
  const answers = db.collection(PLAYGROUND_ANSWERS);
  const links = db.collection(PLAYGROUND_CARD_LINKS);
  return {
    async getAnswer(uid, questionId) {
      const snap = await answers.doc(answerDocId(uid, questionId)).get();
      return snap.exists ? readAnswer(snap.data()!) : null;
    },
    async answersOf(uid) {
      const snap = await answers.where('uid', '==', uid).get();
      return snap.docs.map((d) => readAnswer(d.data()));
    },
    async putAnswer(a) {
      await answers.doc(answerDocId(a.uid, a.questionId)).set({
        uid: a.uid,
        questionId: a.questionId,
        optionId: a.optionId,
        at: Timestamp.fromDate(a.at),
        firstAt: Timestamp.fromDate(a.firstAt),
        history: a.history.map((h) => ({ optionId: h.optionId, at: Timestamp.fromDate(h.at) })),
        shareStories: a.shareStories,
        source: a.source,
        setVersion: a.setVersion,
      });
    },
    async deleteAnswer(uid, questionId) {
      await answers.doc(answerDocId(uid, questionId)).delete();
    },
    async countAnswers(questionId, optionIds) {
      const ofQuestion = answers.where('questionId', '==', questionId);
      const [counts, skipped] = await Promise.all([
        Promise.all(optionIds.map((id) => ofQuestion.where('optionId', '==', id).count().get())),
        ofQuestion.where('optionId', '==', null).count().get(),
      ]);
      const byOption: Record<string, number> = {};
      optionIds.forEach((id, i) => (byOption[id] = counts[i].data().count));
      return { byOption, skipped: skipped.data().count };
    },
    async sharers(questionId, optionId, limit) {
      const snap = await answers.where('questionId', '==', questionId).where('optionId', '==', optionId).where('shareStories', '==', true).get();
      return snap.docs
        .map((d) => readAnswer(d.data()))
        .sort(byLatest)
        .slice(0, limit)
        .map((a) => a.uid);
    },
    async getLink(cardId) {
      const snap = await links.doc(cardId).get();
      return snap.exists ? readLink(snap.data()!) : null;
    },
    async putLink(l) {
      await links.doc(l.cardId).set({
        cardId: l.cardId,
        authorId: l.authorId,
        questionId: l.questionId,
        optionId: l.optionId,
        at: Timestamp.fromDate(l.at),
      });
    },
    async deleteLink(cardId) {
      await links.doc(cardId).delete();
    },
    async linksTo(questionId, optionId, limit) {
      const snap = await links.where('questionId', '==', questionId).where('optionId', '==', optionId).get();
      return snap.docs.map((d) => readLink(d.data())).sort(byLatest).slice(0, limit);
    },
  };
}

/** The production store, on the server's Firestore (the emulator suites hand theirs through the admin module's mock). */
export function playgroundStore(): PlaygroundStore {
  return firestorePlaygroundStore(getAdminDb());
}
