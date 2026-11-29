'use client';

import { useMemo, useRef, type ReactNode } from 'react';
import { storyPictureShape } from '@/lib/design/storyPicture';
import { INK_STRONG } from '@/lib/design/strokes';
import { useElementSize } from '@/lib/hooks/useElementSize';
import { useRevealRef } from '../RevealImg/RevealImg';

export interface OrganicStoryImageProps {
  src: string;
  alt?: string;
  /** Seed for the wobbly clip so the curve is stable across SSR/CSR. */
  seed?: number;
  /** Draw a hand-drawn stroke along the curved edge (editor selection frame). */
  framed?: boolean;
  draggable?: boolean;
  /** Class on the outer box — lets the host own the image's place in the flow. */
  className?: string;
  /** Laid over the picture inside its curve (the writer's shimmer while a picture uploads). */
  overlay?: ReactNode;
}

/**
 * A story-body image shown at its natural size, clipped by the same hand-drawn
 * wobbly curve as the cover image. Unlike `OrganicImage` it never forces a
 * ratio — the curve hugs whatever box the photo lays out. Rendered entirely
 * with `<span>`s so it stays valid inside a markdown paragraph.
 *
 * Natural size within two limits: the column's width, and
 * `--story-image-max-h`. The height cap is what a portrait photo needs — at
 * full width a tall shot is several screens high, so the reader scrolls
 * through a wall of picture and loses the thread of the story. Capped, it
 * stays a picture *in* an article.
 *
 * Fetched lazily, as it nears the viewport. A story's Markdown stores no
 * image size, so its box can't be held open before the photo arrives.
 */
export function OrganicStoryImage({
  src,
  alt = '',
  seed = 7,
  framed = false,
  draggable,
  className,
  overlay,
}: OrganicStoryImageProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const { w, h } = useElementSize(ref);

  // The wobble swings both inward and outward of the box edge, so the photo
  // is zoomed just enough (bleed) that the outward bulges land on real pixels
  // instead of being clipped to nothing.
  const shape = useMemo(() => (w && h ? storyPictureShape(w, h, seed) : undefined), [w, h, seed]);
  const clip = shape?.clip;
  const bleed = shape?.bleed ?? 0;
  // A picture that lands as the reader reaches it sharpens in (lib/images/reveal); one already there just shows.
  const revealRef = useRevealRef<HTMLImageElement>('cover');

  return (
    <span
      className={className}
      style={{
        position: 'relative',
        display: 'block',
        width: 'fit-content',
        maxWidth: '100%',
      }}
    >
      <span
        ref={ref}
        style={{
          display: 'block',
          position: overlay ? 'relative' : undefined,
          lineHeight: 0,
          maxWidth: '100%',
          clipPath: clip ? `path('${clip}')` : undefined,
        }}
      >
        {/* Plain <img>: the clip + slight zoom mask it organically; next/image's
            wrapper/sizing fights that layout. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={revealRef}
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={draggable}
          style={{
            display: 'block',
            width: 'auto',
            height: 'auto',
            maxWidth: '100%',
            maxHeight: 'var(--story-image-max-h)',
            transform: clip ? `scale(${(w + bleed * 2) / w}, ${(h + bleed * 2) / h})` : undefined,
          }}
        />
        {overlay}
      </span>
      {framed && clip && (
        <svg
          aria-hidden
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="none"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            overflow: 'visible',
            pointerEvents: 'none',
          }}
        >
          <path
            d={clip}
            fill="none"
            stroke="var(--color-terracotta)"
            strokeWidth={INK_STRONG}
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  );
}
