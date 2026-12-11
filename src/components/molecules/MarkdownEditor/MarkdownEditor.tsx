'use client';

import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type MutableRefObject, type ReactNode, type Ref } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useToast } from '@/components/providers/ToastProvider';
import { useEditor, EditorContent, useEditorState, type Editor, type EditorOptions } from '@tiptap/react';
import Placeholder from '@tiptap/extension-placeholder';
import { HandDrawnDashedSurface } from '@/components/atoms/HandDrawnDashedBorder/HandDrawnDashedBorder';
import { Divider } from '@/components/atoms/Divider/Divider';
import { Icon } from '@/components/atoms/Icon';
import { SketchLoader } from '@/components/atoms/SketchLoader/SketchLoader';
import { storyLinkWaveStyle } from '@/lib/design/storyLinkWave';
import { useLinkWaveInk } from '@/lib/design/useAppearance';
import { ruleSteps } from '@/lib/design/wavyPath';
import { useElementSize } from '@/lib/hooks/useElementSize';
import { useKeyboardInset } from '@/lib/hooks/useKeyboardInset';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { UnsupportedImage, uploadImageFile } from '@/lib/images/upload';
import type { Card, LinkPreview } from '@/lib/db/types';
import { linkTarget } from '@/lib/links/soleLink';
import { getMarkdown, MarkdownTable, storyExtensions } from '@/lib/markdown/editorSchema';
import { applyStoryLink, canCard, removeStoryLink, storyLinkState, type LinkDisplay } from '@/lib/markdown/storyLinkEdit';
import { StoryLinkPreviewsContext } from '@/components/molecules/StoryLinkCard/StoryLinkPreviews';
import { NodeSelection } from '@tiptap/pm/state';
import { LatinMarks } from '@/lib/markdown/latinMarks';
import type { StoryScript } from '@/lib/text/script';
import '@/styles/story.css';
import { OrganicImageNode } from './OrganicImageNode';
import { insertPictures, swapPicture } from '@/lib/markdown/pictureInsert';
import { CardEmbedNode } from './CardEmbedNode';
import { CurvedBlockquoteNode } from './CurvedBlockquoteNode';
import { bubbleShows, FormatBubble } from './FormatBubble';
import { InsertHandle } from './InsertHandle';
import { KeyboardFormatBar } from './KeyboardFormatBar';
import { HeldSelection, holdSelection } from './heldSelection';
import { LinkCardActionContext, LinkCardNode, LinkEditorOpenContext } from './LinkCardNode';
import { LinkEditor, type LinkSession } from './LinkEditor';
import { ToolButton } from './ToolButton';
import {
  activeFormats,
  buildToolbarPaths,
  NO_FORMATS,
  runFormat,
  TOOLBAR_TOTAL_H,
  TOOLBAR_W,
  toolbarMask,
  type FormatCommand,
} from './formatting';
import styles from './MarkdownEditor.module.css';
import { INK_LIGHT } from '@/lib/design/strokes';
import { useOpenedOnce } from '@/lib/hooks/useOpenedOnce';

// The card picker loads when it is first opened, not with the editor.
const InsertCardModal = dynamic(() => import('./InsertCardModal').then((m) => m.InsertCardModal));

// Any picture the browser can read: compressImage turns it into one the server takes.
const ACCEPTED_IMAGES = 'image/*';

/** A fine pointer that hovers: the canvas's selection bubble and "+"; anything else gets the keyboard bar. */
const FINE_POINTER = '(hover: hover) and (pointer: fine)';
/** How far the caret keeps above the keyboard bar's row, beyond the bar itself. */
const CARET_CLEARANCE = 16;
/** The keyboard bar's row. */
const BAR_ROW_H = 44;

/**
 * How long after typing pauses a deferred story change is read (W5): the whole
 * story is serialized to Markdown then, not on every key.
 */
export const STORY_CHANGE_MS = 250;

function imageFiles(list: FileList | undefined | null): File[] {
  return Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
}

/** What the writer asks of its story field. */
export interface MarkdownEditorHandle {
  /**
   * Puts the caret in the story: at its start, at its end, or where it was
   * (`keep`, the selection the writer left — coming back from the publish step).
   */
  focus(where?: 'start' | 'end' | 'keep'): void;
  /** Whether the story holds no words, pictures or cards. */
  isEmpty(): boolean;
}

export interface MarkdownEditorProps {
  /** Initial / current markdown. Used only to seed the editor — the editor then
   *  owns its content and reports changes via onChange. */
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  seed?: number;
  /**
   * How the story is set (src/styles/story.css, as the reader sets it): its
   * script and the language of its words, on the editable root. Absent, the
   * story is set as CJK with no `lang` of its own.
   */
  script?: StoryScript;
  lang?: string;
  /**
   * `framed` (default): the story inside the form's dashed frame, under a
   * fixed toolbar. `canvas`: the writer's own page — no frame and no toolbar,
   * the story at the reader's measure and type; formatting comes when it is
   * wanted (a selection bubble and a "+" on an empty line for a fine pointer,
   * a bar docked on the keyboard for a finger).
   */
  variant?: 'framed' | 'canvas';
  /** What the writer asks of the field (focus, emptiness). */
  editorRef?: Ref<MarkdownEditorHandle>;
  /** Pictures are on their way into the story (the publish step waits for them). */
  onUploadingChange?: (uploading: boolean) => void;
  /** The story took or lost the focus. */
  onFocusChange?: (focused: boolean) => void;
  /**
   * The live card's stored previews of its links (`linkPreviews`): a link
   * card in the story shows its page's title and picture when it has one.
   */
  linkPreviews?: readonly LinkPreview[];
  /**
   * Given, `onChange` is deferred (W5): the story is serialized to Markdown
   * {@link STORY_CHANGE_MS} after typing pauses, or at once when the field
   * loses the focus — never on every key, which on a long story is the cost of
   * each keystroke. The editor puts a function here that reports a change not
   * yet reported, at once (a no-op when there is none): the host calls it
   * before it reads the story to save, go on or leave. It stays callable
   * through the host's unmount (the editor itself is destroyed a moment later).
   * Absent, every change is reported as it happens.
   */
  flushRef?: MutableRefObject<(() => void) | null>;
}

/**
 * Rich story editor that stores Markdown. Built on Tiptap (ProseMirror) so we
 * get markdown input rules (`## `, `**bold**`, `- list`, `> quote`), the
 * shortcuts, and pictures by paste (Ctrl+V) or drag-drop at the cursor / drop
 * point. The story's type is the reader's own (src/styles/story.css, with the
 * apostrophes inside Latin words set in the Latin face: LatinMarks, a
 * decoration beside the schema, never in it). Framed, it sits in the form's
 * wobbly dashed surface under a HackMD-style fixed toolbar; as the writer's
 * canvas it is the page itself (see `variant`).
 */
function MarkdownEditorImpl({
  value,
  onChange,
  placeholder,
  ariaLabel,
  seed = 17,
  script,
  lang,
  variant = 'framed',
  editorRef,
  onUploadingChange,
  onFocusChange,
  linkPreviews,
  flushRef,
}: MarkdownEditorProps) {
  const t = useTranslations('write.editor');
  const tCard = useTranslations('card');
  const canvas = variant === 'canvas';
  const toast = useToast();
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const cardModalLoaded = useOpenedOnce(cardModalOpen);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  // The object URLs pictures on their way are shown from, let go when the editor goes (an <img> that switched to
  // the stored copy keeps drawing the local one until that has loaded, so they aren't revoked at the swap).
  const localPictures = useRef(new Set<string>());
  useEffect(() => {
    const urls = localPictures.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);
  // The link editor (round 17 §6.2: the house dialog): its session while it is open, and a count of its openings.
  const [linkSession, setLinkSession] = useState<LinkSession | null>(null);
  const [linkKey, setLinkKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // The canvas, and the part of the page it is written in (`data-dialog-host`: the writer's pane), which its
  // dialogs centre over.
  const canvasRef = useRef<HTMLDivElement>(null);
  const dialogHost = useCallback(() => canvasRef.current?.closest<HTMLElement>('[data-dialog-host]') ?? null, []);
  // The toolbar's width sets its wave's turn count (ruleSteps).
  const toolbarRef = useRef<HTMLDivElement>(null);
  const { w: toolbarW } = useElementSize(toolbarRef);
  const toolbarSteps = ruleSteps(toolbarW);

  // The canvas's tools follow the pointer, not the width: null until hydrated (neither is drawn).
  const fine = useMediaQuery(FINE_POINTER);
  const touchBar = canvas && fine === false;
  const kbInset = useKeyboardInset(touchBar && focus);
  // The links' pen wave in the page's wave ink (a new ink makes new editorProps, which useEditor applies).
  const waveInk = useLinkWaveInk();

  // editorProps handlers are captured once at editor creation, so they reach
  // the latest upload logic through a ref instead of a stale closure.
  const insertImagesRef = useRef<(files: File[], pos?: number) => void>(() => {});
  // The selection bubble's element, for Option/Alt+F10.
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const onFocusChangeRef = useRef(onFocusChange);
  onFocusChangeRef.current = onFocusChange;
  // ⌘K / Ctrl+K reaches the latest opener through a ref (editorProps are captured once); only the canvas has one.
  const openLinkRef = useRef<(() => void) | null>(null);

  // The options useEditor compares on every render (W5): the same objects until what they hold changes, so a
  // render of the writer (one per key, once) doesn't make Tiptap set its options and update its view again.
  // The schema and its Markdown come from editorSchema (shared with the native apps' editor island); only the
  // node views are the web's own.
  const tableLabel = tCard('table');
  // The empty story's words, read as the plugin draws (they may change after the editor is made: the writer's
  // playground prompt dropped by its ✕), so a new one never makes new extensions.
  const placeholderRef = useRef(placeholder ?? '');
  placeholderRef.current = placeholder ?? '';
  const extensions = useMemo(
    () => [
      ...storyExtensions({
        blockquote: CurvedBlockquoteNode,
        image: OrganicImageNode,
        cardEmbed: CardEmbedNode,
        linkCard: LinkCardNode,
        // A table's source wears 表格 / Table, so it reads as a table the reader will draw, not code.
        markdownTable: MarkdownTable.configure({ label: tableLabel }),
      }),
      LatinMarks,
      HeldSelection,
      Placeholder.configure({ placeholder: () => placeholderRef.current }),
    ],
    [tableLabel],
  );
  // `value` seeds the editor once; from then on the editor owns its content (see MarkdownEditorProps).
  const [content] = useState(value);
  const scrollBottom = touchBar ? kbInset + BAR_ROW_H + CARET_CLEARANCE : null;
  const editorProps = useMemo<EditorOptions['editorProps']>(
    () => ({
      // A new script (or language, wave ink, keyboard inset…) makes new editorProps, which useEditor applies
      // (setOptions → view.setProps): a new script re-sets the story at once, as it did when they were new on
      // every render.
      attributes: {
        class: [styles.content, canvas && styles.canvasContent, 'story-prose'].filter(Boolean).join(' '),
        ...(script ? { 'data-script': script } : {}),
        ...(lang ? { lang } : {}),
        // The pen wave every link in the story wears (one for all of them here; the reader seeds one per link).
        style: storyLinkWaveStyle('editor', waveInk),
        role: 'textbox',
        'aria-multiline': 'true',
        ...(ariaLabel ? { 'aria-label': ariaLabel } : {}),
      },
      // On a touch screen the caret keeps clear of the keyboard and the bar docked on it.
      ...(scrollBottom != null ? { scrollMargin: { top: 16, right: 0, left: 0, bottom: scrollBottom } } : {}),
      // Pasted screenshots / copied images land at the cursor.
      handlePaste: (_view, event) => {
        const files = imageFiles(event.clipboardData?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        insertImagesRef.current(files);
        return true;
      },
      // Files dragged into the story body land at the drop point. `moved` is
      // an in-editor drag of existing content — let ProseMirror handle that.
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = imageFiles(event.dataTransfer?.files);
        if (files.length === 0) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        insertImagesRef.current(files, coords?.pos);
        return true;
      },
      // Option/Alt+F10 moves the focus into the selection bubble (WAI-ARIA's key for a toolbar of the text);
      // ⌘K / Ctrl+K opens the link editor on the selection.
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k' && openLinkRef.current) {
          event.preventDefault();
          openLinkRef.current();
          return true;
        }
        if (!(event.altKey && event.key === 'F10')) return false;
        const first = bubbleRef.current?.querySelector<HTMLButtonElement>('[data-tool][tabindex="0"], [data-tool]');
        if (!first || bubbleRef.current?.style.visibility === 'hidden') return false;
        event.preventDefault();
        first.focus();
        return true;
      },
    }),
    [canvas, script, lang, waveInk, ariaLabel, scrollBottom],
  );

  // A deferred change (flushRef): the editor whose story changed and isn't reported yet, and its timer.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const deferChange = flushRef != null;
  const pending = useRef<{ editor: Editor; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flushChange = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    clearTimeout(p.timer);
    if (!p.editor.isDestroyed) onChangeRef.current(getMarkdown(p.editor));
  }, []);
  if (flushRef) flushRef.current = flushChange;

  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content,
    editorProps,
    onUpdate: ({ editor }) => {
      if (!deferChange) {
        onChange(getMarkdown(editor));
        return;
      }
      if (pending.current) clearTimeout(pending.current.timer);
      pending.current = { editor, timer: setTimeout(flushChange, STORY_CHANGE_MS) };
    },
    onFocus: () => {
      setFocus(true);
      onFocusChangeRef.current?.(true);
    },
    onBlur: () => {
      flushChange();
      setFocus(false);
      onFocusChangeRef.current?.(false);
    },
  });

  // New words for the empty story: drawn at once (a transaction changing nothing asks the plugin again).
  const drawnPlaceholder = useRef(placeholder);
  useEffect(() => {
    if (drawnPlaceholder.current === placeholder) return;
    drawnPlaceholder.current = placeholder;
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('placeholder', placeholder ?? ''));
  }, [editor, placeholder]);

  useImperativeHandle(
    editorRef,
    () => ({
      focus(where = 'end') {
        if (!editor) return;
        if (where === 'keep') editor.commands.focus();
        else editor.commands.focus(where);
      },
      isEmpty() {
        return editor?.isEmpty ?? true;
      },
    }),
    [editor],
  );

  // The keyboard rising over the caret: bring the caret above the bar once (typing keeps it there).
  const keyboardUp = kbInset > 0;
  useEffect(() => {
    if (keyboardUp && editor && !editor.isDestroyed && editor.isFocused) editor.commands.scrollIntoView();
  }, [keyboardUp, editor]);

  // The writer's page takes a picture dropped anywhere on it, not only on the story's lines: dropped in its margins,
  // beside or under the story, or on the title, it goes into the story at the nearest place — where the browser
  // would otherwise open the file in the writer's place. A drop something else took (the cover's slot) is left to it.
  useEffect(() => {
    if (!canvas || !editor) return;
    const shown = () => !editor.isDestroyed && editor.view.dom.getClientRects().length > 0;
    const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const onDragOver = (e: DragEvent) => {
      if (e.defaultPrevented || !carriesFiles(e) || !shown()) return;
      e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (e.defaultPrevented || !shown()) return;
      const files = imageFiles(e.dataTransfer?.files);
      if (files.length === 0) return;
      e.preventDefault();
      const box = editor.view.dom.getBoundingClientRect();
      const left = Math.min(Math.max(e.clientX, box.left + 1), box.right - 1);
      const top = Math.min(Math.max(e.clientY, box.top + 1), box.bottom - 1);
      const at = editor.view.posAtCoords({ left, top })?.pos ?? editor.state.doc.content.size;
      insertImagesRef.current(files, at);
    };
    document.addEventListener('dragover', onDragOver);
    document.addEventListener('drop', onDrop);
    return () => {
      document.removeEventListener('dragover', onDragOver);
      document.removeEventListener('drop', onDrop);
    };
  }, [canvas, editor]);

  const uploading = uploadingCount > 0;
  useEffect(() => {
    onUploadingChange?.(uploading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploading]);

  const activeStates =
    useEditorState({ editor, selector: (ctx) => activeFormats(ctx.editor) }) ?? NO_FORMATS;
  // The selection is in a link (a picked link card too): the link tool shows washed.
  const linkActive = useEditorState({ editor, selector: (ctx) => (ctx.editor ? storyLinkState(ctx.editor.state) != null : false) }) ?? false;

  /**
   * Opens the link editor on the selection: the caret's link (or a picked card's) prefilled, never the
   * clipboard's; 卡片 | 文字 offered where the link is or will be alone in its paragraph, opening as the
   * link is shown — else 文字 for selected words, 卡片 on an empty line.
   */
  const openLink = useCallback(() => {
    if (!editor || editor.isDestroyed) return;
    const { state } = editor;
    const current = storyLinkState(state);
    const offerCard = canCard(state);
    const words = !state.selection.empty && !(state.selection instanceof NodeSelection);
    const display: LinkDisplay = current ? current.display : offerCard && !words ? 'card' : 'text';
    // The selection bubble (and an empty line's "+") gives way to the dialog; the words it links stay marked
    // while its field has the focus.
    const held = words ? { from: state.selection.from, to: state.selection.to } : null;
    editor.view.dispatch(holdSelection(state.tr.setMeta('formatBubble', 'hide').setMeta('insertHandle', 'hide'), held));
    setLinkSession({ href: current?.href ?? '', display: offerCard ? display : 'text', offerCard, editing: current != null });
    setLinkKey((k) => k + 1);
  }, [editor]);
  openLinkRef.current = canvas ? openLink : null;

  /** 完成: false, the editor staying open, when the address isn't one we link to. */
  /** Lets go of the words the link editor held marked. */
  const letGo = () => editor && !editor.isDestroyed && editor.view.dispatch(holdSelection(editor.state.tr, null));
  /** Back in the story: the selection bubble where words are still selected (it hid for the link editor). */
  const backToWords = () => {
    if (!editor || editor.isDestroyed) return;
    editor.view.focus();
    if (fine !== true || !bubbleShows(editor)) return;
    editor.view.dispatch(editor.state.tr.setMeta('formatBubble', 'show'));
    editor.view.dispatch(editor.state.tr.setMeta('formatBubble', 'updatePosition'));
  };
  const applyLink = (value: string, display: LinkDisplay): boolean => {
    if (!editor || !linkTarget(value)) return false;
    const want = linkSession?.offerCard ? display : 'text';
    // 卡片 where the selection can no longer hold one links it as words instead.
    if (!applyStoryLink(editor, value, want) && !(want === 'card' && applyStoryLink(editor, value, 'text'))) return false;
    letGo();
    setLinkSession(null);
    backToWords();
    return true;
  };
  const removeLink = () => {
    if (!editor) return;
    letGo();
    removeStoryLink(editor);
    setLinkSession(null);
    backToWords();
  };
  const cancelLink = (refocus: boolean) => {
    letGo();
    setLinkSession(null);
    if (refocus) backToWords();
  };

  const { toolbarMaskUrl, toolbarStrokeD } = useMemo(() => {
    const { maskD, strokeD } = buildToolbarPaths(seed + 5, toolbarSteps);
    return { toolbarMaskUrl: toolbarMask(maskD), toolbarStrokeD: strokeD };
  }, [seed, toolbarSteps]);

  insertImagesRef.current = (files, pos) => {
    if (!editor || editor.isDestroyed || files.length === 0) return;
    setImageError(null);
    // Every picture is in the story at once, shown from this device (an object URL) under a shimmer while it
    // uploads (OrganicImageNode); its stored address takes the local one's place when it is in, or it leaves the
    // story if it can't be stored. A save meanwhile writes nothing for it (BlockImage: isLocalPicture).
    const pictures = files.map((file) => ({ file, local: URL.createObjectURL(file) }));
    for (const p of pictures) localPictures.current.add(p.local);
    insertPictures(editor, pictures.map((p) => ({ src: p.local, alt: p.file.name })), pos);
    setUploadingCount((c) => c + pictures.length);
    void (async () => {
      for (const p of pictures) {
        try {
          const { publicUrl } = await uploadImageFile(p.file);
          swapPicture(editor, p.local, publicUrl);
        } catch (e) {
          swapPicture(editor, p.local, null);
          const why = t(e instanceof UnsupportedImage ? 'imageUnsupported' : 'imageUploadError');
          setImageError(why);
          // On the writer's page the line sits under the story, which may be scrolled far from where the
          // picture was going: the shell's toast says it in view (round 8 §3).
          if (canvas) toast.show({ message: why });
        } finally {
          setUploadingCount((c) => c - 1);
        }
      }
    })();
  };

  if (!editor) return null;

  function insertCardLink(card: Card) {
    if (!editor) return;
    const href = `/card/${card.slug ?? card.id}`;
    editor
      .chain()
      .focus()
      .insertContent({ type: 'cardEmbed', attrs: { href, title: card.thoughtCore } })
      .run();
    setCardModalOpen(false);
  }

  const pickImages = () => fileInputRef.current?.click();
  const pickCard = () => setCardModalOpen(true);

  // What every variant keeps: the error line, the picture picker, the card picker.
  const shared = (
    <>
      {imageError && <div className={styles.imageError}>{imageError}</div>}
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_IMAGES}
        multiple
        className={styles.fileInputHidden}
        onChange={(e) => {
          const files = imageFiles(e.currentTarget.files);
          if (files.length > 0) insertImagesRef.current(files);
          e.currentTarget.value = '';
        }}
      />
      {cardModalLoaded && (
        <InsertCardModal open={cardModalOpen} onClose={() => setCardModalOpen(false)} onPick={insertCardLink} />
      )}
    </>
  );

  if (canvas) {
    return (
      <div ref={canvasRef} className={styles.canvas}>
        <StoryLinkPreviewsContext.Provider value={linkPreviews ?? null}>
          <LinkCardActionContext.Provider value={openLink}>
            <LinkEditorOpenContext.Provider value={linkSession != null}>
              <EditorContent editor={editor} />
            </LinkEditorOpenContext.Provider>
          </LinkCardActionContext.Provider>
        </StoryLinkPreviewsContext.Provider>
        {fine === true && (
          <>
            <FormatBubble ref={bubbleRef} editor={editor} seed={seed} linkActive={linkActive} onLink={openLink} hidden={linkSession != null} />
            <InsertHandle editor={editor} seed={seed} onInsertImage={pickImages} onInsertCard={pickCard} onInsertLink={openLink} />
          </>
        )}
        {touchBar && (
          <KeyboardFormatBar
            editor={editor}
            focused={focus}
            inset={kbInset}
            seed={seed}
            uploading={uploading}
            onInsertImage={pickImages}
            onInsertCard={pickCard}
            linkActive={linkActive}
            onLink={openLink}
          />
        )}
        {/* The link editor: the house dialog, for a fine pointer and a finger alike (round 17 §6.2). */}
        <LinkEditor
          session={linkSession}
          sessionKey={linkKey}
          seed={seed}
          onApply={applyLink}
          onRemove={removeLink}
          onCancel={() => cancelLink(true)}
          // Over the part of the page the story is written in (the writer's pane at the desktop split).
          centerOver={dialogHost}
        />
        {uploading && (
          <p className={styles.uploadingLine} role="status">
            <SketchLoader size={15} seed={seed} ariaLabel={t('imageUploading')} />
            {t('imageUploading')}
          </p>
        )}
        {shared}
      </div>
    );
  }

  const btn = (
    label: ReactNode,
    aria: string,
    onClick: () => void,
    opts: { active?: boolean; disabled?: boolean; seed?: number } = {}
  ) => (
    <ToolButton
      label={label}
      aria={aria}
      onClick={onClick}
      active={opts.active}
      disabled={opts.disabled}
      seed={seed + (opts.seed ?? 0)}
    />
  );
  const format = (command: FormatCommand) => () => runFormat(editor, command);

  return (
    <HandDrawnDashedSurface
      seed={seed}
      R={16}
      state={focus ? 'focus' : hover ? 'hover' : 'idle'}
      className={styles.surface}
    >
      <div onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <div ref={toolbarRef} className={styles.toolbarWrap}>
          <div
            aria-hidden
            className={styles.toolbarBg}
            style={{ WebkitMaskImage: toolbarMaskUrl, maskImage: toolbarMaskUrl }}
          />
          <svg
            aria-hidden
            className={styles.toolbarWave}
            viewBox={`0 0 ${TOOLBAR_W} ${TOOLBAR_TOTAL_H}`}
            preserveAspectRatio="none"
          >
            <path
              d={toolbarStrokeD}
              fill="none"
              stroke="color-mix(in oklch, var(--field-border-hover) 45%, transparent)"
              strokeWidth={INK_LIGHT}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className={styles.toolbar} role="toolbar" aria-label={t('toolbarLabel')}>
            {btn(t('bold'), t('bold'), format('bold'), { active: activeStates.bold, seed: 21 })}
            {btn(t('italic'), t('italic'), format('italic'), { active: activeStates.italic, seed: 28 })}
            <Divider orientation="vertical" seed={seed + 3} amplitude={1.2} spacing={4} />
            {btn('H2', t('h2'), format('h2'), { active: activeStates.h2, seed: 35 })}
            {btn('H3', t('h3'), format('h3'), { active: activeStates.h3, seed: 42 })}
            <Divider orientation="vertical" seed={seed + 9} amplitude={1.2} spacing={4} />
            {btn(t('bulletList'), t('bulletList'), format('bulletList'), { active: activeStates.bulletList, seed: 49 })}
            {btn(t('orderedList'), t('orderedList'), format('orderedList'), { active: activeStates.orderedList, seed: 56 })}
            {btn(t('quote'), t('quote'), format('blockquote'), { active: activeStates.blockquote, seed: 63 })}
            <Divider orientation="vertical" seed={seed + 15} amplitude={1.2} spacing={4} />
            {btn(
              <span className={styles.toolBtnIconLabel}>
                <Icon name="cards" size={15} />
                {t('insertCard')}
              </span>,
              t('insertCard'),
              pickCard,
              { seed: 70 }
            )}
            {btn(
              <span className={styles.toolBtnIconLabel}>
                {uploading ? (
                  <SketchLoader size={15} seed={seed} ariaLabel={t('imageUploading')} />
                ) : (
                  <Icon name="image" size={15} />
                )}
                {t('insertImage')}
              </span>,
              t('insertImage'),
              pickImages,
              { disabled: uploading, seed: 77 }
            )}
          </div>
        </div>

        <EditorContent editor={editor} />
        {shared}
      </div>
    </HandDrawnDashedSurface>
  );
}

/** The story field (MarkdownEditorImpl), drawn again only when its props change: not with every render of its host. */
export const MarkdownEditor = memo(MarkdownEditorImpl);
