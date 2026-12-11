// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useImperativeHandle, useState, type Ref } from 'react';
import { act } from '@testing-library/react';
import { cleanup, fireEvent, renderWithIntl, screen, userEvent, waitFor } from '@/../test/render';
import en from '@/messages/en.json';
import playgroundEn from '@/lib/playground/messages/en.json';
import type { MarkdownEditorHandle } from '@/components/molecules/MarkdownEditor/MarkdownEditor';
import { CardEditor, type CardEditorProps, type PrimaryAction } from '@/components/molecules/CardEditor/CardEditor';
import { writeFromParams } from '@/lib/playground/writeFrom';

// The writer opened from a playground question (docs/playground/ui-spec.md §7): a line over the title naming the
// question and the option, with an ✕ that makes it a plain writer again; the option's prompt as the story's
// placeholder, never written into the card; the line kept for the draft on this device across a reload; and at
// publishing, the card linked to the question — for a public, named card only while the step's switch is on, for
// any other kind always (counted, never listed). Where the playground is off, none of it.

const replace = vi.fn();
vi.mock('@/i18n/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace }) }));
vi.mock('@/components/providers/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/lib/db/firestore/client/cards', () => ({
  createCardDraft: vi.fn(),
  newCardId: () => 'newCardId00000000000',
  updateCardDraft: vi.fn(),
  publishCard: vi.fn(),
  deleteCardForever: vi.fn(),
  getPrivateShares: vi.fn(async () => []),
}));
vi.mock('@/lib/db/firestore/client/cardEdits', () => ({
  savePendingCardEdit: vi.fn(),
  applyPendingCardEdit: vi.fn(),
  discardPendingCardEdit: vi.fn(),
}));
vi.mock('@/lib/db/firestore/client/reads', () => ({ getCardById: vi.fn() }));
vi.mock('@/lib/db/firestore/client/draftOutbox', () => ({ onOutboxCaughtUp: () => () => {} }));
vi.mock('@/lib/db/firestore/client/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/db/firestore/client/api')>()),
  callApi: vi.fn(async () => null),
}));
vi.mock('@/lib/data/hooks', () => ({
  useMyProfile: () => ({ data: { id: 'me', handle: 'my-handle', initials: 'MH', avatarSeed: '3', accentColor: 'var(--accent)' } }),
}));
vi.mock('@/lib/hints', () => ({ useHint: () => ({ visible: true, dismiss: vi.fn() }) }));
// The story field (a Tiptap editor, its own suite): a textarea that keeps its contract, its placeholder included.
vi.mock('@/components/molecules/MarkdownEditor/MarkdownEditor', () => ({
  MarkdownEditor: ({
    value,
    onChange,
    ariaLabel,
    placeholder,
    editorRef,
  }: {
    value: string;
    onChange: (v: string) => void;
    ariaLabel?: string;
    placeholder?: string;
    editorRef?: Ref<MarkdownEditorHandle>;
  }) => {
    const [el, setEl] = useState<HTMLTextAreaElement | null>(null);
    useImperativeHandle(editorRef, () => ({ focus: () => el?.focus(), isEmpty: () => !value }) as unknown as MarkdownEditorHandle, [el, value]);
    return <textarea ref={setEl} aria-label={ariaLabel} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />;
  },
}));

import { callApi } from '@/lib/db/firestore/client/api';
import { createCardDraft, publishCard, updateCardDraft } from '@/lib/db/firestore/client/cards';

const messages = { ...en, playground: playgroundEn };
const LINE = 'From “Do you have a dream right now?” · I do, and I\'m working toward it';
const PROMPT = 'How did you know it was this one?';
const LINK = '/api/playground/card-links/draft-1';

function Writer(props: Omit<CardEditorProps, 'onPrimaryActionChange'>) {
  const [action, setAction] = useState<PrimaryAction | null>(null);
  return (
    <>
      {action && (
        <button type="button" disabled={action.disabled} onClick={action.onPress}>
          {action.label}
        </button>
      )}
      <CardEditor {...props} onPrimaryActionChange={setAction} />
    </>
  );
}

const title = () => screen.getByLabelText('One-line title');
const story = () => screen.getByLabelText('Story');
const linkCalls = () => vi.mocked(callApi).mock.calls.filter(([path]) => path === LINK);

async function toPublishStep() {
  fireEvent.change(title(), { target: { value: 'Still here' } });
  fireEvent.change(story(), { target: { value: 'The year I almost stopped, and what kept me going.' } });
  await userEvent.click(screen.getByRole('button', { name: en.write.finish }));
  await waitFor(() => expect(screen.getByRole('region', { name: en.write.publishPanel.saveTitle })).toBeInTheDocument());
}

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/write?question=dream&option=working');
  vi.mocked(createCardDraft).mockResolvedValue({ id: 'draft-1' } as never);
  vi.mocked(updateCardDraft).mockResolvedValue({ id: 'draft-1' } as never);
  vi.mocked(publishCard).mockResolvedValue({ id: 'draft-1', slug: 'still-here' } as never);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
});
afterEach(async () => {
  cleanup();
  await new Promise((r) => setTimeout(r, 0));
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('the writer where the playground is off', () => {
  it('reads nothing from the address and is the plain writer', () => {
    expect(writeFromParams('dream', 'working')).toBeNull();
    renderWithIntl(<Writer locale="en" writeFrom={{ questionId: 'dream', optionId: 'working' }} />, { messages });
    expect(screen.queryByText(LINE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Don\'t write from this question' })).toBeNull();
    expect(story()).toHaveAttribute('placeholder', en.write.storyPlaceholder);
  });
});

describe('the writer opened from a question', () => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_PLAYGROUND', '1'));

  it('takes only questions and options the file has', () => {
    expect(writeFromParams('dream', 'working')).toEqual({ questionId: 'dream', optionId: 'working' });
    expect(writeFromParams('dream', null)).toEqual({ questionId: 'dream', optionId: null });
    expect(writeFromParams('dream', 'no-such-option')).toBeNull();
    expect(writeFromParams('nope', 'working')).toBeNull();
    expect(writeFromParams(null, null)).toBeNull();
  });

  it('says where it starts over the title and puts the option’s prompt in the story — writing neither into the card', () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    const line = screen.getByText(LINE);
    // Over the title.
    expect(line.compareDocumentPosition(title()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(story()).toHaveAttribute('placeholder', PROMPT);
    expect(title()).toHaveValue('');
    expect(story()).toHaveValue('');
  });

  it('names the question alone for a skipper', () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', null)} />, { messages });
    expect(screen.getByText('From “Do you have a dream right now?”')).toBeInTheDocument();
    expect(story()).toHaveAttribute('placeholder', en.write.storyPlaceholder);
  });

  it('drops it with its ✕: the plain placeholder, the address without it, the title focused, no link at publishing', async () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    await userEvent.click(screen.getByRole('button', { name: 'Don\'t write from this question' }));
    expect(story()).toHaveAttribute('placeholder', en.write.storyPlaceholder);
    expect(title()).toHaveFocus();
    expect(window.location.search).toBe('');
    await waitFor(() => expect(screen.queryByText(LINE)).toBeNull());

    await toPublishStep();
    expect(screen.queryByText(/This card will show under/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: en.write.visibility.public }));
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.publish }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/still-here'));
    expect(linkCalls()).toHaveLength(0);
  });

  it('keeps it for the draft on this device: reopened after a reload, the line and the prompt are there', async () => {
    const first = renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    fireEvent.change(title(), { target: { value: 'Still here' } });
    // The first save makes the draft (and swaps the address for /write/draft-1, which no longer says the question).
    await act(async () => void (await new Promise((r) => setTimeout(r, 1700))));
    await waitFor(() => expect(createCardDraft).toHaveBeenCalled());
    expect(window.location.pathname).toBe('/write/draft-1');
    first.unmount();

    renderWithIntl(<Writer locale="en" initial={{ id: 'draft-1', thoughtCore: 'Still here', story: '' }} />, { messages });
    expect(screen.getByText(LINE)).toBeInTheDocument();
    expect(story()).toHaveAttribute('placeholder', PROMPT);
  });

  it('publishing a public, named card links it to the option while the step’s switch is on', async () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    await toPublishStep();
    // A 私人卡 (where a new card starts): such cards aren't placed under an option, and nothing to switch.
    expect(screen.getByText('Anonymous and private cards aren\'t placed under an option')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: en.write.visibility.public }));
    const toggle = screen.getByRole('switch', { name: 'This card will show under “I do, and I\'m working toward it”' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.publish }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/still-here'));
    expect(linkCalls()).toEqual([[LINK, { method: 'PUT', body: { questionId: 'dream', optionId: 'working' } }]]);
    // Settled: nothing kept for the draft any more.
    expect(window.localStorage.getItem('resonance:playground:writeFrom')).toBeNull();
  });

  it('writes no link when the switch is turned off', async () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    await toPublishStep();
    await userEvent.click(screen.getByRole('button', { name: en.write.visibility.public }));
    await userEvent.click(screen.getByRole('switch'));
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.publish }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/still-here'));
    expect(linkCalls()).toHaveLength(0);
  });

  it('links an anonymous card all the same (counted, never listed), with no switch', async () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    await toPublishStep();
    await userEvent.click(screen.getByRole('button', { name: en.write.visibility.anonymous }));
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText('Anonymous and private cards aren\'t placed under an option')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.publishAnonymously }));
    await waitFor(() => expect(linkCalls()).toHaveLength(1));
  });

  it('links a card kept as a 私人卡 too', async () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    await toPublishStep();
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.save }));
    await waitFor(() => expect(linkCalls()).toEqual([[LINK, { method: 'PUT', body: { questionId: 'dream', optionId: 'working' } }]]));
    expect(publishCard).not.toHaveBeenCalled();
  });

  it('links a skipper’s card to the question alone, with no line in the step', async () => {
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', null)} />, { messages });
    await toPublishStep();
    await userEvent.click(screen.getByRole('button', { name: en.write.visibility.public }));
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText(/placed under an option/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.publish }));
    await waitFor(() => expect(linkCalls()).toEqual([[LINK, { method: 'PUT', body: { questionId: 'dream', optionId: null } }]]));
  });

  it('publishes even when the link can’t be written', async () => {
    vi.mocked(callApi).mockRejectedValue(new Error('offline'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderWithIntl(<Writer locale="en" writeFrom={writeFromParams('dream', 'working')} />, { messages });
    await toPublishStep();
    await userEvent.click(screen.getByRole('button', { name: en.write.visibility.public }));
    await userEvent.click(screen.getByRole('button', { name: en.write.publishPanel.publish }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/card/still-here'));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
