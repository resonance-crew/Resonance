import type { FeedCardBody } from '@/lib/api/v1/schemas';
import type { ShareState } from './shares';

/**
 * What /api/playground/* answers (src/app/api/playground). Not part of /api/v1: the playground is the web's
 * experiment alone, so nothing here reaches the OpenAPI contract or the apps.
 */

export type AnswerSourceBody = 'home' | 'signup' | 'share' | 'questions';

/** A person's own answer as they may see it (never anyone else's). */
export interface MyAnswerBody {
  /** null: skipped. */
  optionId: string | null;
  at: string;
  /** The answer before this one, when there was one. */
  previous: { optionId: string | null; at: string } | null;
  shareStories: boolean;
}

/** GET /api/playground/questions */
export interface QuestionListBody {
  questions: { id: string; mine: MyAnswerBody | null }[];
}

/** One layer of an option's stories: a page of cards, and whether more follow. */
export interface StoryLayerBody {
  cards: FeedCardBody[];
  more: boolean;
}

export interface OptionStoriesBody {
  optionId: string;
  /** 「跟你一樣的人」: named public cards by people who chose it and let them stand there, or written from it. */
  same: StoryLayerBody;
  /** 「跟這個選項有關的故事」: public cards nearest the option's anchor (anonymous ones without a byline). */
  near: StoryLayerBody;
}

/** GET /api/playground/questions/{qid} */
export interface QuestionResultsBody {
  questionId: string;
  /** What may be said of how people answered (lib/playground/shares): never a total beside shares. */
  state: ShareState;
  skipped: number;
  /** The viewer's own answer (signed in), or null. */
  mine: MyAnswerBody | null;
  options: OptionStoriesBody[];
}

/** GET /api/playground/questions/{qid}/stories */
export type StoryPageBody = StoryLayerBody;

/** GET /api/playground/for-you */
export interface ForYouBody {
  cards: FeedCardBody[];
}

/** GET /api/playground/card-links/{cardId} */
export interface CardLineBody {
  questionId: string | null;
  /** Only to the card's author (the reader sees the option on the question page, if the author agreed). */
  optionId?: string | null;
}

/** A device's answer, sent when its reader signs in (POST /api/playground/answers/claim). */
export interface DeviceAnswer {
  questionId: string;
  optionId: string | null;
  at: string;
}
