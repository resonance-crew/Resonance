import {
  PLAYGROUND_ANSWERS,
  PLAYGROUND_CARD_LINKS,
  answerDocId,
  type PlaygroundStore,
  type StoredAnswer,
  type StoredCardLink,
} from '@/server/ports/playground';
import type { MemoryState } from './state';

const byLatest = <T extends { at: Date }>(a: T, b: T) => b.at.getTime() - a.at.getTime();

/** The playground's store over a MemoryState's tables (the same names as Firestore's), for unit tests. */
export function memoryPlaygroundStore(state: MemoryState): PlaygroundStore {
  const answers = (where?: (a: StoredAnswer) => boolean) =>
    state.rows<StoredAnswer & Record<string, unknown>>(PLAYGROUND_ANSWERS, where ? (r) => where(r) : undefined).map((r) => r.row as StoredAnswer);
  const links = (where?: (l: StoredCardLink) => boolean) =>
    state.rows<StoredCardLink & Record<string, unknown>>(PLAYGROUND_CARD_LINKS, where ? (r) => where(r) : undefined).map((r) => r.row as StoredCardLink);
  return {
    async getAnswer(uid, questionId) {
      return state.get<StoredAnswer & Record<string, unknown>>(PLAYGROUND_ANSWERS, answerDocId(uid, questionId));
    },
    async answersOf(uid) {
      return answers((a) => a.uid === uid);
    },
    async putAnswer(answer) {
      state.put(PLAYGROUND_ANSWERS, answerDocId(answer.uid, answer.questionId), { ...answer });
    },
    async deleteAnswer(uid, questionId) {
      state.delete(PLAYGROUND_ANSWERS, answerDocId(uid, questionId));
    },
    async countAnswers(questionId, optionIds) {
      const rows = answers((a) => a.questionId === questionId);
      const byOption: Record<string, number> = {};
      for (const id of optionIds) byOption[id] = rows.filter((a) => a.optionId === id).length;
      return { byOption, skipped: rows.filter((a) => a.optionId === null).length };
    },
    async sharers(questionId, optionId, limit) {
      return answers((a) => a.questionId === questionId && a.optionId === optionId && a.shareStories === true)
        .sort(byLatest)
        .slice(0, limit)
        .map((a) => a.uid);
    },
    async getLink(cardId) {
      return state.get<StoredCardLink & Record<string, unknown>>(PLAYGROUND_CARD_LINKS, cardId);
    },
    async putLink(link) {
      state.put(PLAYGROUND_CARD_LINKS, link.cardId, { ...link });
    },
    async deleteLink(cardId) {
      state.delete(PLAYGROUND_CARD_LINKS, cardId);
    },
    async linksTo(questionId, optionId, limit) {
      return links((l) => l.questionId === questionId && l.optionId === optionId)
        .sort(byLatest)
        .slice(0, limit);
    },
  };
}
