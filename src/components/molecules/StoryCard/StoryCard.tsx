'use client';

import { CSSProperties, MouseEvent, ReactNode, memo, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { HandDrawnBorder } from '@/components/atoms/HandDrawnBorder/HandDrawnBorder';

/**
 * The chalk seeds a list of cards shares (the perf audit's W7): card i wears `i % 6`, its filter defined once by the
 * list (`<ChalkFilters seeds={CARD_CHALK_SEEDS}>`, as the thought map does) rather than once per card.
 */
export const CARD_CHALK_SEEDS = [0, 1, 2, 3, 4, 5] as const;
import { BrushWash } from '@/components/atoms/BrushWash/BrushWash';
import { INK, INK_LIGHT } from '@/lib/design/strokes';
import { GrainOverlay } from '@/components/atoms/GrainOverlay/GrainOverlay';
import { STORY_GRAIN } from '@/lib/design/grain';
import { TagPill } from '@/components/atoms/TagPill/TagPill';
import { HandDrawnAvatar } from '@/components/atoms/HandDrawnAvatar/HandDrawnAvatar';
import { OrganicImage } from '@/components/atoms/OrganicImage/OrganicImage';
import { Icon } from '@/components/atoms/Icon';
import { Skeleton } from '@/components/atoms/Skeleton/Skeleton';
import { useElementSize } from '@/lib/hooks/useElementSize';
import { wobRect } from '@/lib/design/wobRect';
import { wavyLine } from '@/lib/design/wavyPath';
import { CARD_HUES } from '@/lib/design/dominantHue';
import { CARD_BORDERS, CARD_FILLS, cardVar, preferredPalette } from '@/lib/design/cardColours';
import type { CoverFrame } from '@/lib/images/coverFrame';
import styles from './StoryCard.module.css';

export interface Story {
  title: string;
  excerpt: string;
  author: string;
  authorInitials: string;
  avatarUrl?: string;
  avatarSeed?: string;
  readTime: string;
  tags: string[];
  imageUrl?: string;
  /** The cover's smaller copy for a list (`media.thumbUrl`, v1 `imageThumbUrl`): offered beside it (W6). */
  imageThumbUrl?: string;
  imageLabel?: string;
  /** Where the cover is looked at (`media.frame`, round 25 §G1). */
  imageFrame?: CoverFrame;
  /** Cover-image dominant hue snapped to the card palette (see lib/design/dominantHue). */
  accentHue?: number;
  /**
   * The title and excerpt are an AI translation (round 25 §F7, 自動翻譯): their script and language, and the name of
   * the small globe the foot row wears for it (「AI 翻譯」).
   */
  translated?: { script: 'cjk' | 'latin'; lang: string; mark: string };
}

// The six families' fills and pens live in lib/design/cardColours (server code
// draws with them too: the link-preview image); re-exported for the cards.
export { CARD_FILLS, CARD_BORDERS };

// Canonical hue list lives in lib/design/dominantHue (shared with the
// cover-image dominant-colour extraction); re-exported for existing consumers.
export { CARD_HUES };

/**
 * Whether the card is drawn as a phone's band (the module CSS's `max-width: 640px`), once the page has hydrated:
 * `null` in the server's HTML and while hydrating — both chromes are there, CSS showing one, so the first paint is
 * already right — then the one the screen shows, the other taken down (the perf audit's W19: every card kept both
 * in the DOM, the hidden one's SVG and grain included). One media query for every card on the page.
 */
const BAND_QUERY = '(max-width: 640px)';
let bandQuery: { of: typeof window.matchMedia; list: MediaQueryList } | null = null;
function bandList(): MediaQueryList | null {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return null;
  // kept while the window's matchMedia is the same one (a test may stand another in)
  if (bandQuery?.of !== window.matchMedia) bandQuery = { of: window.matchMedia, list: window.matchMedia(BAND_QUERY) };
  return bandQuery.list;
}
function subscribeBand(onChange: () => void) {
  const mq = bandList();
  mq?.addEventListener?.('change', onChange);
  return () => mq?.removeEventListener?.('change', onChange);
}
function useBandChrome(): boolean | null {
  return useSyncExternalStore(
    subscribeBand,
    () => bandList()?.matches ?? null,
    () => null
  );
}

function StoryImage({
  label,
  family,
  imageUrl,
  thumbUrl,
  frame,
  seed,
  slot,
  grain = true,
  priority = false,
}: {
  thumbUrl?: string;
  frame?: CoverFrame;
  label: string;
  family: number;
  imageUrl?: string;
  seed: number;
  slot?: ReactNode;
  /** The cover's own grain (a live filter): left off on a card whose paper wears a still grain. */
  grain?: boolean;
  /** Among the first covers of a feed, on screen as it opens: fetched at once, ahead of the rest (WEB-4). */
  priority?: boolean;
}) {
  return (
    <OrganicImage
      priority={priority}
      src={imageUrl}
      thumbSrc={thumbUrl}
      alt={label}
      seed={seed}
      ratio={0.62}
      frame={imageUrl ? frame : undefined}
      className={styles.imagePlaceholder}
      overlay={slot}
      grain={grain ? <GrainOverlay still opacity={STORY_GRAIN.cover} /> : undefined}
    >
      {!imageUrl && (
        <svg
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          viewBox="0 0 320 200"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <rect width="320" height="200" fill={cardVar('fill', family)} />
          {Array.from({ length: 22 }, (_, i) => (
            <line
              key={i}
              x1={i * 22 - 160}
              y1="0"
              x2={i * 22 + 160}
              y2="200"
              stroke={cardVar('stripe', family)}
              strokeWidth={INK_LIGHT}
              strokeOpacity="0.28"
            />
          ))}
          {!slot && (
            <text
              x="50%"
              y="52%"
              textAnchor="middle"
              dominantBaseline="middle"
              fontFamily="monospace"
              fontSize="10.5"
              fill="var(--color-text)"
              fillOpacity="0.42"
            >
              {label}
            </text>
          )}
        </svg>
      )}
    </OrganicImage>
  );
}

/** Wavy section dividers framing a full-bleed mobile card: one along the top
    edge, plus one along the bottom for the last card of the feed. */
function MobileDividers({ d, stroke, isLast, isFirst }: { d: string; stroke: string; isLast: boolean; isFirst: boolean }) {
  const edge = (pos: 'top' | 'bottom') => (
    <svg
      viewBox="0 0 200 6"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={styles.mobileDivider}
      style={pos === 'top' ? { top: -3 } : { bottom: -3 }}
    >
      <path
        d={d}
        transform="translate(0,3)"
        stroke={stroke}
        strokeWidth={INK_LIGHT}
        fill="none"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
  return (
    <>
      {!isFirst && edge('top')}
      {isLast && edge('bottom')}
    </>
  );
}

export interface StoryCardProps {
  story?: Story;
  index?: number;
  isLast?: boolean;
  /**
   * The first card right under the app bar (the home feed): on a phone its
   * band has no top rule — the bar's pen line is its edge — and its paper
   * reaches up under the bar's wave, so nothing shows between the two.
   */
  isFirst?: boolean;
  /** Render the real card chrome (border, fills, colours) but swap text/image/icons for grey blocks. */
  loading?: boolean;
  /**
   * System annotation (e.g. the recommender's「因為…」line) rendered at the
   * very bottom of the card, after the byline, in the handwritten font — a
   * scribbled margin note from Resonance, unmistakably not the author's story.
   */
  quote?: string;
  /**
   * The card's colour family (palette index, CARD_HUES order) as its list
   * chose it (`cardPalettes`, lib/design/cardColours), so it never wears its
   * neighbours' family. Unset: the card's own (cover hue, else position).
   */
  palette?: number;
  /**
   * Laid over the cover's frame (inside its hand-drawn clip, at the card's
   * 0.62 ratio): the writer's preview puts its cover editor here — the striped
   * placeholder's own label then steps aside.
   */
  coverSlot?: ReactNode;
  /**
   * How far a phone's full-bleed band reaches past its column on each side
   * (CSS length; the feed's `--story-bleed` otherwise): the writer's preview
   * passes the page's own pad, so the band meets the window's edges there.
   */
  bleed?: string;
  /**
   * A picture of the card, not a link to it (the writer's preview): no hover
   * wash, no pointer, no arrow. A `group` named by `labelledBy`.
   */
  preview?: boolean;
  /** For `preview`: the id of what names the group (its caption). */
  labelledBy?: string;
  /**
   * The framed card at every width: on a phone too it keeps its hand-drawn
   * outline and its padding rather than becoming a full-bleed band (a card
   * that floats over something — the landing film's stage).
   */
  framed?: boolean;
  /**
   * For a card that moves on every frame (the landing film's stage), which a filter would be drawn again for in
   * WebKit: no live filter at all — no chalk on the paper, no grain over the cover — and the paper's still grain
   * through this tile (a URL). Every card's paper grain is a still tile since the perf audit's W1; this one also
   * leaves the chalk and the cover's grain off.
   */
  stillGrain?: string;
  /**
   * In place of the byline (avatar, name, read time, arrow): what the card
   * offers instead — the landing film's card for the visitor's own story
   * carries its one action here.
   */
  foot?: ReactNode;
  /**
   * The list defines the chalk filters once (`<ChalkFilters seeds={CARD_CHALK_SEEDS}>`): this card only refers to
   * its own (`index % 6`). Without it the card defines its filter itself.
   */
  sharedChalk?: boolean;
  /**
   * The cover is among the first of a feed, on screen as the page opens: requested at once with a high fetch
   * priority, not lazily after layout (the perf audit's WEB-4).
   */
  priorityCover?: boolean;
}

/**
 * A story card. Memoised: a list re-renders for reasons of its own (the
 * viewer's session settling, a page appended, the picks arriving) and a card
 * whose story, place and colour are what they were isn't drawn again — its
 * list hands it the same story object while the card stays the same
 * (CardLinkGrid).
 */
export const StoryCard = memo(function StoryCard({
  story,
  index = 0,
  isLast = false,
  isFirst = false,
  loading = false,
  quote,
  palette,
  coverSlot,
  bleed,
  preview = false,
  labelledBy,
  framed = false,
  stillGrain,
  foot,
  sharedChalk = false,
  priorityCover = false,
}: StoryCardProps) {
  const [hoveredRaw, setHovered] = useState(false);
  const hovered = hoveredRaw && !preview;
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const cardRef = useRef<HTMLElement>(null);
  const { w, h } = useElementSize(cardRef, 340, 480);
  const band = useBandChrome();
  // a framed card has no band at any width; otherwise null (the server's paint) keeps both
  const showBand = !framed && band !== false;
  const showFrame = framed || band !== true;

  const recordPointer = (e: MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ x: e.clientX - r.left, y: e.clientY - r.top });
  };

  // Palette family: the list's choice (no neighbour shares it) when given,
  // else the card's own — its cover's family, or its position's.
  const paletteIdx = palette ?? preferredPalette(story?.accentHue, index);
  // Every colour is the family's palette token (palette.css), so the server's
  // HTML is already right in either scheme and a theme switch needs no render.
  const accentFill = cardVar('fill', paletteIdx);
  // The tag pills are unstroked, and on desktop hover the card's interior
  // washes to near the fill — a pill in the fill itself would blend into it.
  // The family's tag colour (a few points deeper in light) keeps them readable.
  const tagFill = cardVar('tag', paletteIdx);
  const bc1 = cardVar('border', paletteIdx);
  const seed = index * 77 + 13;
  const R = 22;
  const mag = Math.min(w, h) * 0.025;

  const cardInterior = cardVar('interior', paletteIdx);
  const cardHovered = cardVar('hover', paletteIdx);

  const dividerPath = useMemo(() => wavyLine(200, seed + 17, 1.4, 7), [seed]);
  const separatorPath = useMemo(() => wavyLine(200, seed + 91, 1.2, 6), [seed]);

  const borderPath = useMemo(() => {
    if (!w || !h) return '';
    return wobRect(w, h, R, seed, mag, {
      segmentsH: [3, 4],
      segmentsV: [5, 6],
      curve: 0.55,
      cornerJitter: 0.7,
      cornerOffset: 4,
    });
  }, [w, h, R, seed, mag]);

  return (
    <article
      ref={cardRef}
      onMouseEnter={(e) => { recordPointer(e); setHovered(true); }}
      onMouseLeave={(e) => { recordPointer(e); setHovered(false); }}
      className={styles.card}
      data-first={isFirst || undefined}
      data-preview={preview || undefined}
      data-framed={framed || undefined}
      role={preview ? 'group' : undefined}
      aria-labelledby={preview ? labelledBy : undefined}
      style={{
        // Mobile-vs-desktop layout lives in the module CSS (640px media
        // query); the card only supplies its palette as variables.
        '--card-interior': cardInterior,
        ...(bleed ? { '--story-bleed': bleed } : {}),
        // Tint every placeholder shimmer inside with this card's own hue
        // (a lighter shade of the card family), overriding the theme accent.
        '--skeleton-highlight': cardVar('skeleton', paletteIdx),
      } as CSSProperties}
    >
      {loading ? (
        // Both chromes in the server's paint, the module CSS showing one per
        // viewport; once hydrated only the shown one stays (useBandChrome).
        <>
          {showFrame && <div className={styles.skeletonChrome} aria-hidden style={{ background: cardInterior }} />}
          {showBand && (
            <div className={styles.skeletonMobileChrome} aria-hidden>
              <GrainOverlay still opacity={STORY_GRAIN.band} />
              <MobileDividers d={dividerPath} stroke={bc1} isLast={isLast} isFirst={isFirst} />
            </div>
          )}
        </>
      ) : (
        // Both chromes in the server's paint, the module CSS (640px) showing
        // one; once hydrated only the shown one stays (W19, useBandChrome).
        <>
          {/* a framed card has no band to show */}
          {showBand && (
            <div className={styles.mobileChrome} aria-hidden data-mascot="card-edge">
              <GrainOverlay still opacity={STORY_GRAIN.band} />
              <MobileDividers d={dividerPath} stroke={bc1} isLast={isLast} isFirst={isFirst} />
            </div>
          )}
          {showFrame && (
            <div
              className={`${styles.desktopChrome} res-shape-stand-in`}
              aria-hidden
              data-mascot="card-edge"
              // A plain card of the same paper and pen until measured.
              data-shape-pending={w > 0 && h > 0 ? undefined : ''}
              style={
                {
                  '--shape-fill': cardInterior,
                  '--shape-ink': bc1,
                  '--shape-ink-width': `${INK}px`,
                  '--shape-radius': `${R}px`,
                } as CSSProperties
              }
            >
              <HandDrawnBorder
                w={w} h={h} R={R} seed={seed} mag={mag}
                fillColor={cardInterior}
                strokeColor="transparent"
                strokeWidth={0}
                chalkSeed={stillGrain ? null : index % CARD_CHALK_SEEDS.length}
                sharedChalk={sharedChalk}
                segmentsH={[3, 4]} segmentsV={[5, 6]}
                curve={0.55} cornerJitter={0.7} cornerOffset={4}
                d={borderPath}
              />
              <BrushWash
                w={w} h={h} d={borderPath} color={cardHovered}
                x={pos.x} y={pos.y} on={hovered} duration={460}
              />
              {/* The paper's grain: a still tile cut to the outline (the perf audit's W1 — a live
                  ShapeGrain per card was drawn again on every tile a scroll rastered). */}
              {borderPath && (
                <span
                  aria-hidden="true"
                  data-grain="paper"
                  className={stillGrain ? `${styles.stillGrain} ${styles.ownGrain}` : styles.stillGrain}
                  style={
                    {
                      clipPath: `path('${borderPath}')`,
                      ...(stillGrain ? { '--still-grain': `url('${stillGrain}')` } : null),
                      opacity: `calc(${STORY_GRAIN.paper} * var(--grain-scale, 1))`,
                    } as CSSProperties
                  }
                />
              )}
              <HandDrawnBorder
                w={w} h={h} R={R} seed={seed} mag={mag}
                strokeColor={bc1}
                strokeWidth={INK}
                segmentsH={[3, 4]} segmentsV={[5, 6]}
                curve={0.55} cornerJitter={0.7} cornerOffset={4}
                d={borderPath}
              />
            </div>
          )}
        </>
      )}

      <div className={styles.content}>
        {loading ? (
          <div className={styles.imagePlaceholder}>
            {/* Radius mirrors OrganicImage's pre-wobble R so the placeholder
                sits where the hand-drawn image curve will land. */}
            <Skeleton height="100%" radius={18} style={{ position: 'absolute', inset: 0 }} />
          </div>
        ) : (
          <StoryImage
            label={story!.imageLabel || 'story illustration'}
            family={paletteIdx}
            imageUrl={story!.imageUrl}
            thumbUrl={story!.imageThumbUrl}
            frame={story!.imageFrame}
            seed={seed + 5}
            slot={coverSlot}
            grain={!stillGrain}
            priority={priorityCover}
          />
        )}

        <div className={styles.tagRow}>
          {loading ? (
            <>
              <Skeleton width={56} height={22} radius={11} />
              <Skeleton width={72} height={22} radius={11} />
            </>
          ) : (
            // By place: translated tags (自動翻譯) may say two originals alike.
            story!.tags?.slice(0, 4).map((t, i) => (
              <TagPill key={`${i}:${t}`} color={tagFill}>{t}</TagPill>
            ))
          )}
        </div>

        {loading ? (
          <div className={styles.title}>
            <Skeleton height={18} width="90%" />
            <Skeleton height={18} width="55%" style={{ marginTop: 8 }} />
          </div>
        ) : (
          <h3 className={styles.title} lang={story!.translated?.lang} data-script={story!.translated?.script}>
            {story!.title}
          </h3>
        )}

        {loading ? (
          <div className={styles.excerpt} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Skeleton height={13} />
            <Skeleton height={13} />
            <Skeleton height={13} width="70%" />
          </div>
        ) : (
          <p className={styles.excerpt} lang={story!.translated?.lang} data-script={story!.translated?.script}>
            {story!.excerpt}
          </p>
        )}

        <svg
          viewBox="0 0 200 6"
          preserveAspectRatio="none"
          aria-hidden="true"
          className={styles.separator}
        >
          <path
            d={separatorPath}
            transform="translate(0, 3)"
            stroke={cardVar('separator', paletteIdx)}
            strokeWidth={INK_LIGHT}
            fill="none"
            strokeLinecap="round"
          />
        </svg>

        {!loading && foot != null ? (
          <div className={styles.foot} data-mascot="card-foot">
            {foot}
          </div>
        ) : (
          <div className={styles.authorRow} data-mascot="card-foot">
            {loading ? (
              <Skeleton width={30} height={30} circle />
            ) : (
              <HandDrawnAvatar
                src={story!.avatarUrl}
                initials={story!.authorInitials}
                size={30}
                // The card's own family, never the author's colour: on a card's paper another person's colour
                // fought it (the owner, 2026-10-29). The profile and the thread keep the person's.
                color={accentFill}
                seed={Number(story!.avatarSeed) || story!.authorInitials.charCodeAt(0) * 13}
              />
            )}
            <div style={{ flex: 1 }}>
              {loading ? (
                <>
                  <Skeleton width={96} height={13} />
                  <Skeleton width={56} height={11} style={{ marginTop: 6 }} />
                </>
              ) : (
                <>
                  <div className={styles.authorName}>{story!.author}</div>
                  <div className={styles.readTime}>{story!.readTime}</div>
                </>
              )}
            </div>
            {!loading && story!.translated && (
              <span className={styles.translatedMark} role="img" aria-label={story!.translated.mark} title={story!.translated.mark}>
                <Icon name="globe" size={12} strokeWidth={INK_LIGHT} />
              </span>
            )}
            {loading ? (
              <Skeleton width={18} height={18} circle />
            ) : preview ? null : (
              <Icon
                name="arrow-right"
                size={18}
                strokeWidth={INK}
                style={{ opacity: hovered ? 0.7 : 0.28, transition: 'opacity 180ms' }}
              />
            )}
          </div>
        )}

        {!loading && quote && (
          <aside className={styles.systemNote} style={{ color: cardVar('note-ink', paletteIdx) }}>
            <Icon
              name="sparkle"
              size={13}
              strokeWidth={INK_LIGHT}
              style={{ flexShrink: 0, marginTop: 5 }}
            />
            <span>{quote}</span>
          </aside>
        )}
      </div>
    </article>
  );
});
