import { describe, expect, it } from 'vitest';
import { answerSource } from './source';

// Entry C (journey §11): a link a friend pasted arrives untagged and from elsewhere (or with no referrer at all), and
// is recorded as `share`; the site's own ways in say where they came from.
const ORIGIN = 'https://playground.resonance.channel';

describe('answerSource', () => {
  it('takes the tag of the way in the site linked', () => {
    expect(answerSource('home', '', ORIGIN)).toBe('home');
    expect(answerSource('signup', `${ORIGIN}/zh-TW/signup`, ORIGIN)).toBe('signup');
    expect(answerSource('questions', `${ORIGIN}/zh-TW/questions`, ORIGIN)).toBe('questions');
  });

  it('calls an untagged arrival from elsewhere, or from nowhere, a shared link', () => {
    expect(answerSource(null, '', ORIGIN)).toBe('share');
    expect(answerSource(null, 'https://l.instagram.com/', ORIGIN)).toBe('share');
    expect(answerSource('device', 'https://line.me/', ORIGIN)).toBe('share');
  });

  it('calls an untagged page reached from this site (back from sign-in) the questions', () => {
    expect(answerSource(null, `${ORIGIN}/zh-TW/signin?next=%2Fzh-TW%2Fquestions%2Fdream`, ORIGIN)).toBe('questions');
  });
});
