import { describe, expect, it } from 'vitest';
import en from './messages/en.json';
import zh from './messages/zh-TW.json';
import { QUESTIONS, SKIP_WORDS } from './questions';

// The playground's words keep the copy rule (CLAUDE.md #12, src/messages/punctuation.test.ts): a string of one
// sentence or a fragment ends without a full stop in either language — its UI strings, and the questions' own words,
// options and prompts (src/lib/playground/questions.ts). They live outside src/messages (that file's every key becomes
// an app string), so this test holds them to the rule instead; both languages carry the same keys.

type Tree = { [key: string]: string | Tree };
function flatten(tree: Tree, prefix = '', out: [string, string][] = []): [string, string][] {
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.push([path, value]);
    else flatten(value, path, out);
  }
  return out;
}

const CLOSERS = '」』"”’）)';
const zhEnd = new RegExp(`[。！？][${CLOSERS}]*$`);
const zhSentences = (text: string) => (text.replace(zhEnd, '').match(/[。！？]/g) ?? []).length + 1;
const enSentences = (text: string) =>
  (text.replace(new RegExp(`[.!?][${CLOSERS}]*$`), '').match(new RegExp(`[.!?][${CLOSERS}]*\\s`, 'g')) ?? []).length + 1;

/** English dialog bodies of one full sentence that keep their period (Apple's style). */
const EN_DIALOG_BODIES = new Set(['withdraw.body']);

const questionWords = (locale: 'zh-TW' | 'en'): [string, string][] => [
  ['skip', SKIP_WORDS[locale]],
  ...QUESTIONS.flatMap((q) => [
    [`${q.id}.text`, q.text[locale]] as [string, string],
    ...q.options.flatMap((o) => [[`${q.id}.${o.id}`, o.text[locale]] as [string, string], [`${q.id}.${o.id}.prompt`, o.prompt[locale]] as [string, string]]),
  ]),
];

const zhStrings = [...flatten(zh as Tree), ...questionWords('zh-TW')];
const enStrings = [...flatten(en as Tree), ...questionWords('en')];

describe("the playground's copy", () => {
  it('has the same keys in both languages', () => {
    expect(flatten(en as Tree).map(([k]) => k)).toEqual(flatten(zh as Tree).map(([k]) => k));
  });

  it('zh-TW: no one-sentence string ends with 。, and a longer one ends its last sentence', () => {
    expect(zhStrings.filter(([, t]) => zhSentences(t) === 1 && /。[」』"”’）)]*$/.test(t))).toEqual([]);
    expect(zhStrings.filter(([, t]) => zhSentences(t) >= 2 && !/[。！？…⋯][」』"”’）)]*$/.test(t))).toEqual([]);
  });

  it('en: no one-sentence string ends with a period, unless it is a dialog body', () => {
    expect(enStrings.filter(([k, t]) => enSentences(t) === 1 && /[^.]\.$/.test(t) && !EN_DIALOG_BODIES.has(k))).toEqual([]);
    for (const key of EN_DIALOG_BODIES) expect(new Map(enStrings).get(key)).toMatch(/[^.]\.$/);
    expect(enStrings.filter(([, t]) => enSentences(t) >= 2 && !/[.!?…][”’"')]*$/.test(t))).toEqual([]);
  });

  it('never says 共振 (the tap alone is 共振)', () => {
    expect(zhStrings.filter(([, t]) => t.includes('共振'))).toEqual([]);
  });
});
