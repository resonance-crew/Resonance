'use client';

import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import { OrganicStoryImage } from '@/components/atoms/OrganicImage/OrganicStoryImage';
import { seedFromString } from '@/lib/design/prng';
import { BlockImage, isLocalPicture } from '@/lib/markdown/editorSchema';
import { NodeRemoveButton } from './NodeRemoveButton';
import styles from './MarkdownEditor.module.css';

function ImageView({ node, selected, deleteNode }: NodeViewProps) {
  const t = useTranslations('write.editor');
  const src = String(node.attrs.src ?? '');
  // Shown from this device while it uploads (MarkdownEditor swaps in the stored address once it is there).
  const uploading = isLocalPicture(src);
  return (
    // The whole picture is its drag handle: a React node view starts no drag without one (Tiptap cancels a
    // dragstart on the node view's own element unless the press began on a `data-drag-handle`).
    <NodeViewWrapper
      className={`${styles.imageNode} story-picture`}
      data-drag-handle=""
      data-uploading={uploading || undefined}
      aria-busy={uploading || undefined}
    >
      {/* Same curved clip as the published article; selection draws a
          hand-drawn stroke along that same curve instead of a rectangle. */}
      <OrganicStoryImage
        src={src}
        alt={String(node.attrs.alt ?? '')}
        seed={seedFromString(src)}
        framed={selected}
        draggable={false}
        overlay={uploading ? <span className={styles.imageUploadingVeil} aria-hidden /> : undefined}
      />
      {selected && <NodeRemoveButton onClick={() => deleteNode()} label={t('removeImage')} />}
    </NodeViewWrapper>
  );
}

/**
 * The story image (block, see BlockImage) rendered through a node view so the
 * editor shows the exact organic curve the article will, a selection frame
 * that follows that curve, and an explicit "×" remove button. Backspace on
 * the selected node still deletes natively. A picture on its way shows from
 * this device at once, under a shimmer, until its upload is done.
 */
export const OrganicImageNode = BlockImage.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});
