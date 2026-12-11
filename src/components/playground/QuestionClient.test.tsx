// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRConfig } from 'swr';
import { cleanup, renderWithIntl, screen, userEvent, within } from '@/../test/render';
import { ToastProvider } from '@/components/providers/ToastProvider';
import enMessages from '@/messages/en.json';
import playgroundEn from '@/lib/playground/messages/en.json';
import type { FeedCardBody } from '@/lib/api/v1/schemas';
import type { QuestionResultsBody } from '@/lib/playground/types';

// A question's page as a reader meets it: answer mode shows the rows and nothing else; one tap (an option or the
// skip) turns the rows into results and opens the stories. Signed out, the answer stays on this device and no write
// reaches the server; signed in, it is a PUT. An anonymous card under an option carries no byline.

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => ({ user: auth.user, loading: false }) }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/questions/dream',
}));
const api = vi.hoisted(() => ({ calls: [] as { path: string; method: string; body?: unknown }[], results: null as unknown }));
vi.mock('@/lib/db/firestore/client/api', () => ({
  callApi: async (path: string, init: { method?: string; body?: unknown } = {}) => {
    api.calls.push({ path, method: init.method ?? 'GET', body: init.body });
    if ((init.method ?? 'GET') === 'GET' && path.startsWith('/api/playground/questions/')) return api.results;
    if (init.method === 'PUT') return { optionId: (init.body as { optionId: string | null }).optionId, at: new Date().toISOString(), previous: null, shareStories: false };
    return null;
  },
}));

import { QuestionClient } from './QuestionClient';

const messages = { ...enMessages, playground: playgroundEn };

function feedCard(id: string, extra: Partial<FeedCardBody> = {}): FeedCardBody {
  return {
    id,
    slug: null,
    title: `Card ${id}`,
    excerpt: 'Something that stayed',
    tags: [],
    publishedAt: '2026-12-01T00:00:00.000Z',
    author: { id: 'bob', handle: 'bob', initials: 'BO', accentColor: 'x', avatarUrl: null, avatarSeed: null },
    anonymous: false,
    visibility: 'public',
    imageUrl: null,
    imageThumbUrl: null,
    imageLabel: null,
    imageFrame: null,
    summaryTranslations: null,
    accentHue: null,
    readMinutes: 1,
    referenceCardId: null,
    reason: null,
    ...extra,
  } as FeedCardBody;
}

function results(mine: QuestionResultsBody['mine'] = null): QuestionResultsBody {
  const empty = { cards: [], more: false };
  return {
    questionId: 'dream',
    state: { kind: 'counting', answered: 4 },
    skipped: 2,
    mine,
    options: [
      { optionId: 'working', same: empty, near: { cards: [feedCard('anon1', { anonymous: true, author: null, title: 'An unnamed one' })], more: false } },
      { optionId: 'not-started', same: empty, near: empty },
      { optionId: 'searching', same: { cards: [feedCard('named1', { title: 'A named one' })], more: false }, near: empty },
      { optionId: 'doubting', same: empty, near: empty },
    ],
  };
}

function page(from: string | null = null, questionId = 'dream') {
  return renderWithIntl(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ToastProvider>
        <QuestionClient questionId={questionId} from={from} />
      </ToastProvider>
    </SWRConfig>,
    { messages },
  );
}

beforeEach(() => {
  window.localStorage.clear();
  api.calls = [];
  api.results = results();
  auth.user = null;
});
afterEach(() => vi.restoreAllMocks());

describe('a question page', () => {
  it('shows the question and its rows, and no stories before an answer', async () => {
    page();
    expect(screen.getByRole('heading', { level: 1, name: 'Do you have a dream right now?' })).toBeTruthy();
    expect(screen.getByText('Question 1 of 6')).toBeTruthy();
    expect(await screen.findByRole('button', { name: "I do, and I'm working toward it" })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip, just looking' })).toBeTruthy();
    expect(screen.queryByText('Your choice')).toBeNull();
    expect(screen.queryByText('A named one')).toBeNull();
  });

  it('leads on to the other questions: the list, and the next question by its words; the last has no next', async () => {
    page();
    const nav = await screen.findByRole('navigation', { name: 'Other questions' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/questions', '/questions/idol?from=questions']);
    expect(links[1].textContent).toBe('Next: Who do you look up to, and why?');
    cleanup();

    page(null, 'major');
    const last = await screen.findByRole('navigation', { name: 'Other questions' });
    expect(within(last).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/questions']);
  });

  it('from sign-up the page keeps to its one question: no way on to the others', async () => {
    page('signup');
    await screen.findByRole('button', { name: 'Skip, just looking' });
    expect(screen.queryByRole('navigation', { name: 'Other questions' })).toBeNull();
  });

  it('signed out: one tap keeps the answer on this device, writes nothing to the server, and opens the stories', async () => {
    page();
    await userEvent.click(await screen.findByRole('button', { name: "I do, and I'm working toward it" }));
    expect(await screen.findByText('Your choice', {}, { timeout: 3000 })).toBeTruthy();
    const kept = JSON.parse(window.localStorage.getItem('resonance:playground:answers')!);
    expect(kept.dream.optionId).toBe('working');
    expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([]);
    // Counts under the threshold: how many, never a share.
    expect(screen.getByText('4 people have answered so far, shares show from 10')).toBeTruthy();
    // How many skipped: on the skip row's slot alone, never a second line under it.
    expect(screen.getByText('2 skipped')).toBeTruthy();
    expect(screen.queryByText(/more people skipped it/)).toBeNull();
    expect(screen.getByText(/Your answer stays on this device until you/)).toBeTruthy();
    // Nobody stands under the option yet: the write block says so, after the near stories.
    expect(screen.getByText('No one has put a story here yet, yours could be the first')).toBeTruthy();
    // The anonymous card near the option shows with no byline.
    expect(screen.getAllByText('An unnamed one').length).toBeGreaterThan(0);
    expect(screen.queryByText('@bob')).toBeNull();
  });

  it('signed out: a skip leads to every option alike', async () => {
    page();
    await userEvent.click(await screen.findByRole('button', { name: 'Skip, just looking' }));
    expect(await screen.findByText("You skipped it, every option's stories are below", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Every option' })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('resonance:playground:answers')!).dream.optionId).toBeNull();
    expect(screen.getAllByText('No stories for this option yet')).toHaveLength(2);
  });

  it('signed in: the answer is a PUT with its source, and the share switch appears', async () => {
    auth.user = { id: 'me' };
    page('home');
    await userEvent.click(await screen.findByRole('button', { name: 'I have one, but haven’t started'.replace('’', "'") }));
    await screen.findByText('Your choice', {}, { timeout: 3000 });
    expect(api.calls.find((c) => c.method === 'PUT')).toEqual({ path: '/api/playground/answers/dream', method: 'PUT', body: { optionId: 'not-started', source: 'home' } });
    expect(screen.getByRole('switch', { name: 'Put my stories here too' })).toBeTruthy();
    expect(window.localStorage.getItem('resonance:playground:answers')).toBeNull();
  });

  it('arrives in results mode with an answer already given', async () => {
    auth.user = { id: 'me' };
    api.results = results({ optionId: 'searching', at: new Date().toISOString(), previous: null, shareStories: true });
    page();
    expect(await screen.findByText('Your choice')).toBeTruthy();
    expect(screen.getAllByText('A named one').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Change my answer' })).toBeTruthy();
  });

  it('while the stories load: the heads and the layer label stand in place, only the cards are skeletons', async () => {
    window.localStorage.setItem(
      'resonance:playground:answers',
      JSON.stringify({ dream: { optionId: 'working', at: new Date().toISOString(), previous: null, shareStories: false } }),
    );
    api.results = new Promise(() => undefined);
    page();
    expect(await screen.findByText('Your choice')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: "I do, and I'm working toward it" })).toBeTruthy();
    expect(screen.getByText('People like you')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'The other options' })).toBeTruthy();
    // Three under the reader's option, a row under each of the three others (one card a row in jsdom's phone width).
    expect(screen.getAllByRole('status', { name: 'Loading' }).length).toBe(4);
  });
});
