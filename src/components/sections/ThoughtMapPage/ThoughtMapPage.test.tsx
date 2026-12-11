// @vitest-environment jsdom
import * as React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { renderWithIntl, screen, userEvent, within } from '@/../test/render';
import en from '@/messages/en.json';
import { mockElementSize } from '@/../test/organic';
import type { Card } from '@/lib/db/types';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push, replace: vi.fn() }),
}));
vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
}));
const mine = { id: 'mine', authorId: 'me', thoughtCore: 'My card', publishedAt: new Date('2026-09-01'), visibility: 'public' } as Card;
// A 私人卡 never published (round 9 §1): from the map, opened in the editor all the same (round 10 §1).
const myPrivate = { id: 'kept', authorId: 'me', thoughtCore: 'Kept to myself', publishedAt: null, visibility: 'private' } as Card;
const theirs = { id: 'theirs', slug: 'bobs-walk', authorId: 'bob', thoughtCore: 'Bob’s walk' } as Card;
vi.mock('@/components/molecules/ThoughtMap/ThoughtMapBoard', () => ({
  ThoughtMapBoard: ({ onOpenCard }: { onOpenCard?: (card: Card) => void }) => (
    <div>
      <button onClick={() => onOpenCard?.(mine)}>open mine</button>
      <button onClick={() => onOpenCard?.(theirs)}>open theirs</button>
      <button onClick={() => onOpenCard?.(myPrivate)}>open my private card</button>
    </div>
  ),
}));
const saveNow = vi.fn(async () => {});
// The pane's editor, as the page sees it: its handle, its ✓, and its step (kept to itself).
vi.mock('@/components/sections/WriteWorkspace/OpenedCardPane', () => ({
  OpenedCardPane: ({
    card,
    editorRef,
    editorProps,
  }: {
    card: Card;
    editorRef?: React.Ref<unknown>;
    editorProps?: {
      onStepChange?: (s: 'write' | 'publish') => void;
      onPrimaryActionChange?: (a: unknown) => void;
    };
  }) => {
    const [step, setStep] = React.useState<'write' | 'publish'>('write');
    const go = (next: 'write' | 'publish') => {
      setStep(next);
      editorProps?.onStepChange?.(next);
    };
    React.useImperativeHandle(editorRef, () => ({
      saveNow,
      hasWork: () => false,
      cardId: () => card.id,
      stepBack: () => (step === 'publish' ? (go('write'), true) : false),
    }));
    React.useEffect(() => {
      editorProps?.onPrimaryActionChange?.(
        step === 'write' ? { label: 'Done', disabled: false, loading: false, onPress: () => go('publish') } : null,
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [step]);
    return (
      <p>
        opened: {card.thoughtCore} ({step})
      </p>
    );
  },
}));

import { ThoughtMapPage } from './ThoughtMapPage';

mockElementSize(120, 40);

const realMatchMedia = window.matchMedia;
function screenAtSplit(wide: boolean) {
  window.matchMedia = vi.fn(
    (query: string) =>
      ({
        matches: wide && /min-width/.test(query),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
}
afterEach(() => {
  window.matchMedia = realMatchMedia;
  vi.clearAllMocks();
});

describe('the thought-map page', () => {
  // At the split, one page with the writer's: my card opens in the pane beside the map, someone else's on its
  // own page, and folding the pane away saves what it shows at once.
  it('opens my card in the pane and someone else’s on its page at the split', async () => {
    screenAtSplit(true);
    renderWithIntl(<ThoughtMapPage />);
    await userEvent.click(screen.getByRole('button', { name: 'open theirs' }));
    expect(push).toHaveBeenCalledWith('/card/bobs-walk');
    expect(screen.queryByText(/opened:/)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    expect(await screen.findByText('opened: My card (write)')).toBeInTheDocument();
    const divider = screen.getByRole('separator');
    divider.focus();
    await userEvent.keyboard('{Enter}');
    expect(saveNow).toHaveBeenCalledTimes(1);
    expect(screen.getByText('opened: My card (write)')).toBeInTheDocument();
  });

  // Below it the pane covers the map, and someone else's card opens there as its reading panel, as before.
  it('opens someone else’s card in the covering pane below the split', async () => {
    screenAtSplit(false);
    renderWithIntl(<ThoughtMapPage />);
    await userEvent.click(screen.getByRole('button', { name: 'open theirs' }));
    expect(push).not.toHaveBeenCalled();
    expect(await screen.findByText('opened: Bob’s walk (write)')).toBeInTheDocument();
  });

  // Round 10 §1: from the map a 私人卡 opens in the editor as a shared card of mine does — below the split
  // (the pane covering the map) and at it (the pane beside it) alike — never on its card page.
  it('opens a 私人卡 in the editor, below the split and at it', async () => {
    for (const wide of [false, true]) {
      screenAtSplit(wide);
      const view = renderWithIntl(<ThoughtMapPage />);
      await userEvent.click(screen.getByRole('button', { name: 'open my private card' }));
      expect(await screen.findByText('opened: Kept to myself (write)')).toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
      view.unmount();
    }
  });

  // The pane's editor writes in two steps, as the writer's page does, with no address of its own.
  it('ends the pane’s header with ✓, and names the publish step there with its way back', async () => {
    screenAtSplit(false);
    const pushState = vi.spyOn(window.history, 'pushState');
    renderWithIntl(<ThoughtMapPage />, {});
    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    await screen.findByText('opened: My card (write)');
    const header = () => screen.getByRole('heading', { level: 2 }).closest('header')!;
    expect(screen.getByRole('heading', { level: 2, name: en.write.editPublishedTitle })).toBeInTheDocument();
    await userEvent.click(within(header()).getByRole('button', { name: en.write.finish }));

    expect(screen.getByText('opened: My card (publish)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: en.write.publishPanel.updateTitle })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.write.finish })).toBeNull();
    // Its back: to writing, the pane staying open.
    await userEvent.click(screen.getByRole('button', { name: en.write.leaveStay }));
    expect(screen.getByText('opened: My card (write)')).toBeInTheDocument();
    expect(pushState).not.toHaveBeenCalled();
    pushState.mockRestore();
  });

  it('floats ✓ over the pane at the split', async () => {
    screenAtSplit(true);
    renderWithIntl(<ThoughtMapPage />);
    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    await screen.findByText('opened: My card (write)');
    await userEvent.click(screen.getByRole('button', { name: en.write.finish }));
    expect(screen.getByText('opened: My card (publish)')).toBeInTheDocument();
  });

  // Opening the same card again keeps its ✓ intact rather than clearing action without remounting the editor.
  it('keeps ✓ visible when opening the card already open in the pane', async () => {
    screenAtSplit(true);
    renderWithIntl(<ThoughtMapPage />);
    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    await screen.findByText('opened: My card (write)');
    expect(screen.getByRole('button', { name: en.write.finish })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    expect(screen.getByRole('button', { name: en.write.finish })).toBeInTheDocument();
  });
});
