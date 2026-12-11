import type { AnswerSourceBody } from './types';

const TAGGED: readonly AnswerSourceBody[] = ['home', 'signup', 'share', 'questions'];

/**
 * Where a first answer came from (journey §11, `playgroundAnswers.source`). The site's own ways in tag the page's
 * link (`?from=home` from the home band, `signup` after sign-up, `questions` from the list); an untagged arrival from
 * another site, or with no referrer at all (a link pasted into LINE or IG opens with none), is entry C, a shared link
 * — the flow test found nothing ever recorded `share`. An untagged page reached from this site (a sign-in coming
 * back) is `questions`.
 */
export function answerSource(from: string | null, referrer: string, origin: string): AnswerSourceBody {
  if (from && TAGGED.includes(from as AnswerSourceBody)) return from as AnswerSourceBody;
  let fromHere = false;
  try {
    fromHere = !!referrer && new URL(referrer).origin === origin;
  } catch {
    fromHere = false;
  }
  return fromHere ? 'questions' : 'share';
}
