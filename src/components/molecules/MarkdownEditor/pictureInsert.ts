import type { Editor } from '@tiptap/react';
import { GapCursor } from '@tiptap/pm/gapcursor';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';

export interface PictureAttrs {
  src: string;
  alt: string;
}

/**
 * Puts pictures into the story, in order: at `pos` (a drop point) or at the selection — never over a picture or
 * card that is picked (a NodeSelection), which would replace it: a picture pasted while the last one is still
 * framed goes after it (2026-11-29: the second paste took the first one's place). The caret then rests after the
 * last of them — in the line after it, or a new last line, or a gap cursor between two blocks — so the next
 * paste or drop goes below it, and typing doesn't replace it.
 */
export function insertPictures(editor: Editor, pictures: readonly PictureAttrs[], pos?: number): void {
  if (pictures.length === 0 || editor.isDestroyed) return;
  const nodes = pictures.map((attrs) => ({ type: 'image', attrs: { ...attrs } }));
  const { state } = editor;
  const at = pos != null ? Math.min(Math.max(pos, 0), state.doc.content.size) : state.selection instanceof NodeSelection ? state.selection.to : null;
  const chain = editor.chain().focus();
  (at != null ? chain.insertContentAt(at, nodes) : chain.insertContent(nodes)).run();
  caretAfterPicture(editor, pictures[pictures.length - 1].src);
}

/** The caret after the picture shown from `src` (the last with it): see {@link insertPictures}. */
function caretAfterPicture(editor: Editor, src: string): void {
  const { state } = editor;
  let after = -1;
  state.doc.descendants((node, p) => {
    if (node.type.name === 'image' && node.attrs.src === src) after = p + node.nodeSize;
  });
  if (after < 0) return;
  const $after = state.doc.resolve(after);
  const next = $after.nodeAfter;
  let tr = state.tr;
  if (next?.isTextblock) {
    tr = tr.setSelection(TextSelection.create(tr.doc, after + 1));
  } else if (!next) {
    // The last block of its doc, quote or list item: a new last line (a trailing empty line writes nothing).
    const paragraph = state.schema.nodes.paragraph;
    if (!paragraph || !$after.parent.canReplaceWith($after.index(), $after.index(), paragraph)) return;
    tr = tr.insert(after, paragraph.create());
    tr = tr.setSelection(TextSelection.create(tr.doc, after + 1));
  } else {
    // Another block right after it (a picture, a card): a gap cursor between them, without an empty line (which a
    // save would keep as space).
    tr = tr.setSelection(new GapCursor($after));
  }
  editor.view.dispatch(tr.scrollIntoView());
}

/**
 * The picture shown from the local `src` takes its stored address (`stored`), or leaves the story (`null`: its
 * upload failed) — every copy of it (one pasted again meanwhile too), wherever it was moved. Outside the undo
 * history: undoing the insert still takes the picture out, and nothing undoes it back to the local address.
 */
export function swapPicture(editor: Editor, src: string, stored: string | null): void {
  if (editor.isDestroyed) return;
  const { state } = editor;
  const hits: { pos: number; attrs: Record<string, unknown>; size: number }[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'image' && node.attrs.src === src) hits.push({ pos, attrs: node.attrs, size: node.nodeSize });
  });
  if (hits.length === 0) return;
  const tr = state.tr;
  for (const hit of hits.reverse()) {
    if (stored) tr.setNodeMarkup(hit.pos, undefined, { ...hit.attrs, src: stored });
    else tr.delete(hit.pos, hit.pos + hit.size);
  }
  tr.setMeta('addToHistory', false);
  editor.view.dispatch(tr);
}
