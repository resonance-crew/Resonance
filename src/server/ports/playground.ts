/**
 * The playground's own store (docs/playground/journey.md §13): two server-only collections, written by the Admin SDK
 * alone (the rules refuse every client read and write).
 *
 * - `playgroundAnswers/{uid}_{questionId}` — a person's latest answer to a question (null: they skipped), its
 *   earlier ones, and whether their named public cards may stand under the option they chose.
 * - `playgroundCardLinks/{cardId}` — a card written from a question (and an option), by its author.
 *
 * Kept apart from DataRepos on purpose: the playground runs only where `NEXT_PUBLIC_PLAYGROUND=1`, and no production
 * service reads it. Both collections hold a uid and are in the account registry (domain/schema/registry.ts), so the
 * account purge deletes them with the account.
 */

export type AnswerSource = 'home' | 'signup' | 'share' | 'questions' | 'device';

export interface AnswerHistoryEntry {
  optionId: string | null;
  at: Date;
}

export interface StoredAnswer {
  uid: string;
  questionId: string;
  /** null: skipped. */
  optionId: string | null;
  at: Date;
  firstAt: Date;
  /** Earlier answers, oldest first, at most ANSWER_HISTORY_MAX. */
  history: AnswerHistoryEntry[];
  /** 「把我的故事也放在這裡」: the person's named public cards stand under the option they chose. */
  shareStories: boolean;
  /** Where the first answer came from. */
  source: AnswerSource;
  setVersion: number;
}

export interface StoredCardLink {
  cardId: string;
  authorId: string;
  questionId: string;
  /** null: written from the question after skipping it. */
  optionId: string | null;
  at: Date;
}

export interface QuestionCountsRead {
  byOption: Record<string, number>;
  skipped: number;
}

export interface PlaygroundStore {
  getAnswer(uid: string, questionId: string): Promise<StoredAnswer | null>;
  /** Every answer of a person (their latest per question). */
  answersOf(uid: string): Promise<StoredAnswer[]>;
  putAnswer(answer: StoredAnswer): Promise<void>;
  deleteAnswer(uid: string, questionId: string): Promise<void>;
  /** How many chose each of `optionIds`, and how many skipped. */
  countAnswers(questionId: string, optionIds: readonly string[]): Promise<QuestionCountsRead>;
  /** Up to `limit` people who chose the option and let their stories stand under it, the latest answers first. */
  sharers(questionId: string, optionId: string, limit: number): Promise<string[]>;
  getLink(cardId: string): Promise<StoredCardLink | null>;
  putLink(link: StoredCardLink): Promise<void>;
  deleteLink(cardId: string): Promise<void>;
  /** Up to `limit` cards written from the option, the latest first. */
  linksTo(questionId: string, optionId: string, limit: number): Promise<StoredCardLink[]>;
}

export const PLAYGROUND_ANSWERS = 'playgroundAnswers';
export const PLAYGROUND_CARD_LINKS = 'playgroundCardLinks';

export const answerDocId = (uid: string, questionId: string) => `${uid}_${questionId}`;

/**
 * A card's link to the question it was written from, as stored: it names the card's author so the account's purge
 * finds it (the registry's `rows`) and the link holds only for its author's card. Never sent to anyone.
 */
export function cardLinkRow(cardId: string, author: string, questionId: string, optionId: string | null, at: Date): StoredCardLink {
  return { cardId, authorId: author, questionId, optionId, at };
}
