// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRConfig } from 'swr';
import { renderWithIntl, screen, userEvent } from '@/../test/render';
import { ToastProvider } from '@/components/providers/ToastProvider';
import enMessages from '@/messages/en.json';
import playgroundEn from '@/lib/playground/messages/en.json';
import type { FeedCardBody } from '@/lib/api/v1/schemas';
import type { QuestionResultsBody } from '@/lib/playground/types';

// Flow test (2026-12-11, emulator run of docs/playground/journey.md §10 「還沒有人回答這題 → 你是第一個回答的人」):
// - signed in, the first person to answer a question is told 「目前 1 人回答，滿 10 人後會顯示比例」, never 「你是第一個
//   回答的人」: the server counts their own answer, so the state is `counting` (1), never `none`;
// - signed out, with no one else's answer, the page says 「你是第一個回答的人」 right above 「你的回答只留在這台裝置，
//   登入後才會算進來」 — every signed-out visitor is told they're first, and their answer isn't counted at all.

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

function page(from: string | null = null) {
  return renderWithIntl(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <ToastProvider>
        <QuestionClient questionId="dream" from={from} />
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


function firstResults(state: QuestionResultsBody['state'], mine: QuestionResultsBody['mine']): QuestionResultsBody {
  const r = results(mine);
  return { ...r, state, skipped: 0, options: r.options.map((o) => ({ ...o, same: { cards: [], more: false }, near: { cards: [], more: false } })) };
}

describe('the first answer to a question', () => {
  it('signed in: the one person who answered (themselves) is told they are the first', async () => {
    auth.user = { id: 'me' };
    api.results = firstResults({ kind: 'counting', answered: 1 }, { optionId: 'working', at: new Date().toISOString(), previous: null, shareStories: false });
    page();
    expect(await screen.findByText('Your choice')).toBeTruthy();
    expect(screen.getByText("You're the first to answer")).toBeTruthy();
  });

  it('signed out: an answer kept on this device alone is never called the first', async () => {
    api.results = firstResults({ kind: 'none' }, null);
    page();
    await userEvent.click(await screen.findByRole('button', { name: "I do, and I'm working toward it" }));
    expect(await screen.findByText('Your choice', {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText(/Your answer stays on this device until you/)).toBeTruthy();
    expect(screen.queryByText("You're the first to answer")).toBeNull();
    expect(screen.getByText('No one else has answered yet')).toBeTruthy();
  });
});
