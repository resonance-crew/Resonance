// @vitest-environment jsdom
import * as React from 'react';
import { afterEach, beforeEach, describe, it, expect, onTestFinished, vi } from 'vitest';
import { act, fireEvent, renderWithIntl, screen, userEvent, waitFor, within } from '@/../test/render';
import en from '@/messages/en.json';
import type { Card } from '@/lib/db/types';

// The editor is its own suite (CardEditor.test: what counts as work, what
// saving writes); here it is the handle the page asks, and a field that
// remembers what was typed into it for as long as it stays mounted.
const editor = vi.hoisted(() => ({
  hasWork: vi.fn(() => false),
  saveNow: vi.fn(async () => {}),
  cardId: vi.fn((): string | undefined => undefined),
  stepBack: vi.fn(() => false),
}));
// It reports its ✓ to the page, which draws it; pressed, it asks for the publish step, and the bar's back
// from there asks for writing again (CardEditor's own contract, its suite's).
vi.mock('@/components/molecules/CardEditor/CardEditor', () => ({
  CardEditor: ({
    ref,
    step = 'write',
    onStepChange,
    onPrimaryActionChange,
    onShowCard,
    startPublic,
    inlineStepBack,
  }: {
    ref?: React.Ref<unknown>;
    step?: 'write' | 'publish';
    onStepChange?: (s: 'write' | 'publish') => void;
    onPrimaryActionChange?: (a: unknown) => void;
    onShowCard?: (href: string) => void;
    startPublic?: boolean;
    inlineStepBack?: boolean;
  }) => {
    React.useImperativeHandle(ref, () => ({
      ...editor,
      stepBack: () => {
        editor.stepBack();
        if (step !== 'publish') return false;
        onStepChange?.('write');
        return true;
      },
    }));
    React.useEffect(() => {
      onPrimaryActionChange?.(
        step === 'write' ? { label: 'Done', disabled: false, loading: false, onPress: () => onStepChange?.('publish') } : null,
      );
    }, [step, onStepChange, onPrimaryActionChange]);
    return (
      <>
        <textarea aria-label="Draft" />
        <p>step: {step}</p>
        {startPublic && <p>starts public</p>}
        {step === 'publish' && inlineStepBack && <p>the step’s own back</p>}
        {step === 'publish' && <button onClick={() => onShowCard?.('/card/draft')}>Keep as a private card</button>}
      </>
    );
  },
}));

const back = vi.fn();
const replace = vi.fn();
const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ back, push, replace }),
}));
/** How many entries this tab's history holds (jsdom's starts with one: a tab opened on the writer). */
let historyLength = 2;
Object.defineProperty(window.history, 'length', { configurable: true, get: () => historyLength });
vi.mock('@/components/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
}));

/** Cards on the map: one of the viewer's own, an original they resonated with, and the draft's own (`draft`). */
const mine = { id: 'mine', authorId: 'me', thoughtCore: 'My older card', publishedAt: new Date('2026-09-01') } as Card;
const theirs = { id: 'theirs', authorId: 'bob', thoughtCore: 'Bob’s walk', publishedAt: new Date('2026-09-02') } as Card;
const draftCard = { id: 'draft', authorId: 'me', thoughtCore: 'The draft' } as Card;
vi.mock('@/components/molecules/ThoughtMap/ThoughtMapBoard', () => ({
  ThoughtMapBoard: ({ onOpenCard }: { onOpenCard?: (card: Card) => void }) => (
    <div>
      <button onClick={() => onOpenCard?.(mine)}>open mine</button>
      <button onClick={() => onOpenCard?.(theirs)}>open theirs</button>
      <button onClick={() => onOpenCard?.(draftCard)}>open the draft</button>
    </div>
  ),
}));
/** The editor of a card opened from the map, as the page sees it. */
const openedEditor = vi.hoisted(() => ({
  hasWork: vi.fn(() => false),
  saveNow: vi.fn(async () => {}),
  cardId: vi.fn((): string | undefined => undefined),
  stepBack: vi.fn(() => false),
}));
vi.mock('./OpenedCardPane', () => ({
  OpenedCardPane: ({
    card,
    editorRef,
    editorProps,
  }: {
    card: Card;
    editorRef?: React.Ref<typeof openedEditor>;
    editorProps?: { onPrimaryActionChange?: (a: unknown) => void };
  }) => {
    React.useImperativeHandle(editorRef, () => openedEditor);
    const report = React.useRef(editorProps?.onPrimaryActionChange);
    report.current = editorProps?.onPrimaryActionChange;
    React.useEffect(() => {
      report.current?.({ label: en.write.finish, disabled: false, loading: false, onPress: () => {} });
    }, []);
    return <p>opened: {card.thoughtCore}</p>;
  },
}));
vi.mock('./LazyOriginalCardPanel', () => ({ OriginalCardPanel: () => null }));

import { WriteWorkspace } from './WriteWorkspace';

/** A desktop at the split, where the map lies beside the draft (`wide = false`: a narrower window). */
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
// Each test opens the writer at its own address (an earlier one may have left the step's in the tab's).
beforeEach(() => {
  screenAtSplit(true);
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  window.matchMedia = realMatchMedia;
  vi.clearAllMocks();
  editor.hasWork.mockReturnValue(false);
  editor.cardId.mockReturnValue(undefined);
  openedEditor.hasWork.mockReturnValue(false);
  historyLength = 2;
});

const leaveButton = () => screen.getByRole('button', { name: en.me.thoughtMap.leave });
const backArrow = () => screen.getByRole('button', { name: en.app.nav.back });
/** The dialog's Leave (named as the Leave over the map is). */
const confirmLeave = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: en.write.leaveConfirm }));

describe('the writer at the split', () => {
  // One page with the thought map's: no bar over it, the Leave over the map its way back; the title is the
  // page's heading still, for a screen reader.
  it('has no bar: the Leave over the map is the way out', () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    expect(screen.queryByRole('button', { name: en.app.nav.back })).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: en.write.title })).toBeInTheDocument();
    expect(leaveButton()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.write.closeEditor })).toBeNull();
    expect(screen.getByRole('separator', { name: en.write.resizeDivider })).toBeInTheDocument();
  });

  it('leaves at once when nothing written would be left behind', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(leaveButton());
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(editor.saveNow).toHaveBeenCalled();
  });

  it('asks first when it would leave written work, in the apps’ words', async () => {
    editor.hasWork.mockReturnValue(true);
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(leaveButton());

    const dialog = screen.getByRole('dialog', { name: en.write.leaveTitle });
    expect(dialog).toHaveTextContent(en.write.leaveBody);
    await userEvent.click(screen.getByRole('button', { name: en.write.leaveStay }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(back).not.toHaveBeenCalled();

    // Leaving saves what is on screen first, then goes.
    await userEvent.click(leaveButton());
    await confirmLeave();
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(editor.saveNow).toHaveBeenCalledTimes(1);
    expect(editor.saveNow.mock.invocationCallOrder[0]).toBeLessThan(back.mock.invocationCallOrder[0]);
  });

  it('says a live card’s revision is kept but not applied', async () => {
    editor.hasWork.mockReturnValue(true);
    renderWithIntl(
      <WriteWorkspace
        title={en.write.editPublishedTitle}
        locale="en"
        initial={{ id: 'live', publishedAt: new Date('2026-08-01'), thoughtCore: 'Live' }}
      />,
    );
    await userEvent.click(leaveButton());
    expect(screen.getByRole('dialog')).toHaveTextContent(en.write.leaveBodyRevision);
  });

  it('still leaves when the save before it fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    editor.saveNow.mockRejectedValueOnce(new Error('offline'));
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(leaveButton());
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });

  // Folding the pane away by its divider saves the draft at once and keeps it as it was.
  // The owner (2026-10-28): beside the map the Leave is the map's own way out — from the publish step too — and the
  // step has its own back to writing; only at the whole width is the Leave both (round 17 §5.3).
  it('leaves from the publish step beside the map, and is the step’s back only at the whole width', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('step: publish')).toBeInTheDocument();
    expect(screen.getByText('the step’s own back')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.write.leaveStay })).toBeNull();

    // The whole width: the step's own back goes, and the Leave (its glyph) returns to writing.
    const divider = screen.getByRole('separator');
    divider.focus();
    fireEvent.keyDown(divider, { key: 'Home' });
    expect(screen.queryByText('the step’s own back')).toBeNull();
    const glyph = screen.getAllByRole('button', { name: en.write.leaveStay }).find((b) => !b.closest('[inert]'))!;
    await userEvent.click(glyph);
    expect(screen.getByText('step: write')).toBeInTheDocument();
    expect(back).not.toHaveBeenCalled();

    // Back beside the map, the step's Leave leaves the page.
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('the step’s own back')).toBeInTheDocument();
    await userEvent.click(leaveButton());
    await waitFor(() => expect(back).toHaveBeenCalled());
  });

  it('saves the draft at once when its pane is folded away, and keeps it', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Draft' }), 'kept');
    const divider = screen.getByRole('separator');
    divider.focus();
    fireEvent.keyDown(divider, { key: 'Enter' });
    expect(editor.saveNow).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('separator', { name: en.write.openEditor })).toBeInTheDocument();
    fireEvent.keyDown(divider, { key: 'Enter' });
    expect(screen.getByRole('textbox', { name: 'Draft' })).toHaveValue('kept');
  });
});

describe('the writer below the split', () => {
  beforeEach(() => screenAtSplit(false));

  // As on the apps' writer page: the bar names the page, and the Leave over the map is the split's.
  it('carries the back arrow and the page’s title, and nothing floats over the pane', () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    expect(screen.getByRole('heading', { level: 1, name: en.write.title })).toBeInTheDocument();
    expect(backArrow()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.write.closeEditor })).toBeNull();
    expect(screen.queryByRole('button', { name: en.me.thoughtMap.leave })).toBeNull();
  });

  it('asks first when its back would leave written work', async () => {
    editor.hasWork.mockReturnValue(true);
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(backArrow());
    expect(screen.getByRole('dialog', { name: en.write.leaveTitle })).toBeInTheDocument();
    await confirmLeave();
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  });
});

// ✓ opens the publish step in place, and the address says so: the browser's back returns to writing.
describe('the publish step', () => {
  const nextButton = () => screen.getByRole('button', { name: en.write.finish });
  beforeEach(() => {
    window.history.replaceState(null, '', '/en/write/draft');
  });

  it('puts ✓ at the end of the bar below the split, and floats it over the pane at the split', () => {
    screenAtSplit(false);
    const { unmount } = renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    expect(within(screen.getByRole('banner')).getByRole('button', { name: en.write.finish })).toBeInTheDocument();
    unmount();
    screenAtSplit(true);
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    expect(screen.queryByRole('banner')).toBeNull();
    expect(nextButton()).toBeInTheDocument();
  });

  it('enters the step under its own address, and the browser’s back returns to writing', async () => {
    screenAtSplit(false);
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    await userEvent.click(nextButton());
    expect(window.location.search).toBe('?step=publish');
    expect(screen.getByText('step: publish')).toBeInTheDocument();
    // The bar names the step, its back is the way back to writing, and the step's foot has the verb.
    expect(screen.getByRole('heading', { level: 1, name: en.write.publishPanel.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: en.write.leaveStay })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.write.finish })).toBeNull();

    act(() => window.history.back());
    await waitFor(() => expect(screen.getByText('step: write')).toBeInTheDocument());
    expect(window.location.search).toBe('');
    expect(screen.getByRole('heading', { level: 1, name: en.write.editTitle })).toBeInTheDocument();
  });

  it('goes back to writing from the step without asking, and asks from writing as ever', async () => {
    screenAtSplit(false);
    editor.hasWork.mockReturnValue(true);
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    await userEvent.click(nextButton());
    await userEvent.click(screen.getByRole('button', { name: en.write.leaveStay }));
    await waitFor(() => expect(screen.getByText('step: write')).toBeInTheDocument());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(back).not.toHaveBeenCalled();

    await userEvent.click(backArrow());
    expect(screen.getByRole('dialog', { name: en.write.leaveTitle })).toBeInTheDocument();
  });

  // Kept as a 私人卡 from the step (round 9 §1): its entry is popped first, then the card's page takes the
  // writer's own — so back from the card goes where the writer came from, never to the writer or its step.
  it('shows a kept 私人卡’s page in the writer’s entry, past the step’s own', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    await userEvent.click(nextButton());
    expect(window.location.search).toBe('?step=publish');
    await userEvent.click(screen.getByRole('button', { name: 'Keep as a private card' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/draft'));
    expect(window.location.search).toBe('');
    expect(back).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  // 2026-11-29: 儲存 sometimes left the writer on screen. Next restores the popped entry in its own popstate
  // listener, and discards a navigation started before that restore — ours, when ours was added first.
  it('goes to the kept card only after every popstate listener — the router’s own — has heard the pop', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    await userEvent.click(nextButton());
    // A listener added after the workspace's, as the router's is on a page hydrated in one pass.
    const replacedBeforeRouter: boolean[] = [];
    const router = () => replacedBeforeRouter.push(replace.mock.calls.length > 0);
    window.addEventListener('popstate', router);
    try {
      await userEvent.click(screen.getByRole('button', { name: 'Keep as a private card' }));
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/draft'));
      expect(replacedBeforeRouter).toEqual([false]);
    } finally {
      window.removeEventListener('popstate', router);
    }
  });

  it('still shows the kept card when the way back pops nothing', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    await userEvent.click(nextButton());
    const historyBack = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    try {
      await userEvent.click(screen.getByRole('button', { name: 'Keep as a private card' }));
      expect(historyBack).toHaveBeenCalled();
      await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/draft'), { timeout: 2000 });
    } finally {
      historyBack.mockRestore();
    }
  });

  it('opens at the step when its address says so (a reload), and loses the step from it in place', async () => {
    screenAtSplit(false);
    window.history.replaceState(null, '', '/en/write/draft?step=publish');
    const pushState = vi.spyOn(window.history, 'pushState');
    onTestFinished(() => pushState.mockRestore());
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    expect(await screen.findByText('step: publish')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: en.write.leaveStay }));
    expect(screen.getByText('step: write')).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(pushState).not.toHaveBeenCalled();
  });
});

describe('a 私人卡’s 公開發表', () => {
  // Round 12 §3: its ⋯ opens the writer at the publish step with 公開 chosen (`&audience=public`), read once and
  // dropped from the address, so going back to writing or a reload doesn't carry it.
  it('opens the step with 公開 chosen, and leaves the address saying only the step', async () => {
    screenAtSplit(false);
    window.history.replaceState(null, '', '/en/write/draft?step=publish&audience=public');
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    expect(await screen.findByText('step: publish')).toBeInTheDocument();
    expect(screen.getByText('starts public')).toBeInTheDocument();
    expect(window.location.search).toBe('?step=publish');
  });

  it('chooses nothing for a plain step address', async () => {
    screenAtSplit(false);
    window.history.replaceState(null, '', '/en/write/draft?step=publish');
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    expect(await screen.findByText('step: publish')).toBeInTheDocument();
    expect(screen.queryByText('starts public')).toBeNull();
  });
});

describe('a card opened from the map', () => {
  // In place: the draft is saved first and waits under it, the same one, still holding what was typed —
  // the draft's own card on the map brings it back. No step in the tab's history: the way out leaves.
  it('opens one of mine in the pane, and the draft’s own card brings the draft back as it was', async () => {
    const pushState = vi.spyOn(window.history, 'pushState');
    onTestFinished(() => pushState.mockRestore());
    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'draft', story: 'x' }} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Draft' }), 'not lost');

    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    expect(screen.getByText('opened: My older card')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Draft' })).toBeNull();
    expect(editor.saveNow).toHaveBeenCalledTimes(1);
    expect(pushState).not.toHaveBeenCalled();

    // The draft's own card.
    await userEvent.click(screen.getByRole('button', { name: 'open the draft' }));
    expect(screen.queryByText(/opened:/)).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Draft' })).toHaveValue('not lost');
    expect(back).not.toHaveBeenCalled();
  });

  // A fresh /write's draft gets its id at its first save, in the editor: the route's `initial` never has one.
  it('knows a fresh draft’s own card once its first save made it', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    editor.cardId.mockReturnValue('mine');
    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    expect(screen.queryByText('opened: My older card')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Draft' })).toBeInTheDocument();
  });

  // Someone else's card is read on its own page — the draft saved first, so its address is the draft's.
  it('opens someone else’s card on its own page, after saving the draft', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(screen.getByRole('button', { name: 'open theirs' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/card/theirs'));
    expect(editor.saveNow.mock.invocationCallOrder[0]).toBeLessThan(push.mock.invocationCallOrder[0]);
    expect(screen.queryByText(/opened:/)).toBeNull();
  });

  // The way out asks for the card the pane shows too, and saves both before it goes.
  it('asks before leaving work in a card opened over the draft, in its words', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    openedEditor.hasWork.mockReturnValue(true);
    await userEvent.click(leaveButton());
    // My older card is live: its revision is kept, not applied.
    expect(screen.getByRole('dialog')).toHaveTextContent(en.write.leaveBodyRevision);
    await confirmLeave();
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(openedEditor.saveNow).toHaveBeenCalled();
  });

  // Opening the same card again (double-click then Open, or reopening after folding) keeps its ✓ intact:
  // the editor stays mounted, so clearing openedAction would drop the button until a remount.
  it('keeps ✓ visible when opening the card already open in the pane', async () => {
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    expect(screen.getByRole('button', { name: en.write.finish })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'open mine' }));
    expect(screen.getByRole('button', { name: en.write.finish })).toBeInTheDocument();
  });
});

describe('a writer opened in a tab of its own', () => {
  // A bookmark, a pasted address, a Write link opened in a new tab: nothing in the tab to go back to.
  it('leaves for the feed (an edit: the card box), and its way out answers every time', async () => {
    historyLength = 1;
    const { unmount } = renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(leaveButton());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/home'));
    expect(back).not.toHaveBeenCalled();
    unmount();

    renderWithIntl(<WriteWorkspace title={en.write.editTitle} locale="en" initial={{ id: 'd1', story: 'x' }} />);
    await userEvent.click(leaveButton());
    await waitFor(() => expect(replace).toHaveBeenLastCalledWith('/me'));
  });

  // Stepped back to as the tab's first page (its later pages ahead of it): the history is long, but nothing of
  // ours lies behind — the Navigation API says so where there is one.
  it('leaves for the feed from the tab’s first page, pages ahead of it or not', async () => {
    vi.stubGlobal('navigation', { canGoBack: false });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(leaveButton());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/home'));
    expect(back).not.toHaveBeenCalled();
  });

  it('asks again and leaves on Leave after a way back that went nowhere', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithIntl(<WriteWorkspace title={en.write.title} locale="en" />);
    await userEvent.click(leaveButton());
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    // Still here: the router's back went nowhere.
    await vi.advanceTimersByTimeAsync(1600);
    editor.hasWork.mockReturnValue(true);
    await userEvent.click(leaveButton());
    await confirmLeave();
    await waitFor(() => expect(back).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.useRealTimers();
  });
});
