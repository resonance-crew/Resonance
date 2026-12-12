// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRConfig } from 'swr';
import { cleanup, renderWithIntl, screen } from '@/../test/render';
import { ToastProvider } from '@/components/providers/ToastProvider';
import enMessages from '@/messages/en.json';
import playgroundEn from '@/lib/playground/messages/en.json';
import { QUESTIONS } from '@/lib/playground/questions';

// The home band on every home open (the owner, 2026-12-12: 「每次进到首页都可以有那个问题的区块」): a second open the
// same day still shows it — the old once-a-day mark left on a device changes nothing — and after all six are answered
// it asks the one answered longest ago again, 「過了一陣子」 only once that was a month back.

vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/home',
}));
vi.mock('@/lib/db/firestore/client/api', () => ({ callApi: async () => null }));

import { QuestionBand } from './QuestionBand';

const messages = { ...enMessages, playground: playgroundEn };
const DAY = 24 * 60 * 60_000;

function open() {
  return renderWithIntl(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ToastProvider>
        <QuestionBand feedShown={false} onShown={() => {}} />
      </ToastProvider>
    </SWRConfig>,
    { messages },
  );
}

function answerAll(daysAgo: (i: number) => number) {
  const answers = Object.fromEntries(
    QUESTIONS.map((q, i) => [q.id, { optionId: q.options[0].id, at: new Date(Date.now() - daysAgo(i) * DAY).toISOString(), previous: null, shareStories: false }]),
  );
  window.localStorage.setItem('resonance:playground:answers', JSON.stringify(answers));
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('QuestionBand', () => {
  it('shows on every home open: a second open the same day, and with an old once-a-day mark on the device', async () => {
    const today = new Date();
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    window.localStorage.setItem('resonance:playground:homeBandDay', key);
    open();
    expect(await screen.findByRole('heading', { level: 2, name: 'Do you have a dream right now?' })).toBeTruthy();
    cleanup();
    open();
    expect(await screen.findByRole('heading', { level: 2, name: 'Do you have a dream right now?' })).toBeTruthy();
    expect(screen.getByText("Today's question")).toBeTruthy();
  });

  it('after all six, asks the one answered longest ago again — 「once more」 within a month', async () => {
    answerAll((i) => (i === 2 ? 3 : 1));
    open();
    const heading = await screen.findByRole('heading', { level: 2 });
    expect(heading.textContent).toBe(QUESTIONS[2].text.en);
    expect(screen.getByText('Once more: still the same?')).toBeTruthy();
  });

  it('and 「it has been a while」 once that answer is a month old', async () => {
    answerAll((i) => (i === 4 ? 40 : 2));
    open();
    const heading = await screen.findByRole('heading', { level: 2 });
    expect(heading.textContent).toBe(QUESTIONS[4].text.en);
    expect(screen.getByText("It's been a while. Still the same?")).toBeTruthy();
  });
});
