'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CardViewerActions } from './CardViewerActions';
import { useAuth } from '@/components/providers/AuthProvider';
import type { CardTapBody } from '@/lib/api/v1/schemas';
import type { StoryScript } from '@/lib/text/script';

export interface ReadAfterAreaProps {
  cardId: string;
  cardTitle: string;
  /** The card this one replies to, if any (the picker never offers it). */
  referenceCardId?: string;
  author: { id: string; handle: string; initials: string; accentColor: string };
  /** The resonance tap as the server answers this reader (`CardDetail.tap`). */
  tap?: CardTapBody | null;
  /** What ends the capsule's row, at the column's end: 收藏 and, after a long story, the card's share and ⋯; nothing on a phone. */
  trailing?: ReactNode;
  /** The story is on screen in translation: the passages' dialog is not offered (round 27 §U1.1). */
  translated?: boolean;
  /** In translation, each pick's words as the translation says them (round 35): handed to the who-resonated list. */
  quoteWords?: ReadonlyMap<string, string>;
  /** The story's script on screen (src/lib/text/script.ts): the passages' rows are set in its type. */
  script?: StoryScript;
}

/**
 * The「讀後區」— everything a reader can do after finishing a story (round 26 §U1): the three answers in one capsule
 * (共振, 寄小紙條, 用卡片回應), the card's passive actions ending its row, the faces' line right above it (round 30), and the note written in place right under it — never a
 * dialog over the story (SETTLED, the owner's: 「不要做成 pop ups，因為它會擋住這個畫面上其他東西」). It fades in only
 * when scrolled to, so reading itself carries no pressure. The paper puppets stand on the capsule alone (its
 * `role="group"`, lib/mascots/reading): the faces' line and the note never move their ground.
 */
export function ReadAfterArea({ cardId, cardTitle, referenceCardId, author, tap, trailing, translated, script, quoteWords }: ReadAfterAreaProps) {
  const { user, loading } = useAuth();
  const isOwner = !!user && user.id === author.id;
  const hidden = loading || isOwner;

  // Fade in on first viewport entry (IntersectionObserver; shows immediately
  // where the API is unavailable, e.g. jsdom, or under reduced motion).
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (shown || hidden) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(true);
      return;
    }
    const inOrAboveViewport = () => {
      const rect = el.getBoundingClientRect();
      // Reveal once the block enters (or sits above) the viewport: no bottom dead zone that can trap
      // the end row at opacity: 0 when a short/translated story stops near the viewport's bottom edge.
      return rect.height > 0 && rect.top < window.innerHeight;
    };
    if (inOrAboveViewport()) {
      setShown(true);
      return;
    }
    let done = false;
    const reveal = () => {
      if (done) return;
      done = true;
      setShown(true);
      io.disconnect();
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
    const check = () => {
      if (inOrAboveViewport()) reveal();
    };
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting || e.boundingClientRect.top < window.innerHeight)) reveal();
      },
      { rootMargin: '0px', threshold: 0 },
    );
    io.observe(el);
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      done = true;
      io.disconnect();
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
    };
  }, [shown, hidden]);

  if (hidden) return null;

  return (
    <div
      ref={ref}
      data-mascot="respond"
      style={{
        opacity: shown ? 1 : 0,
        transform: shown ? 'none' : 'translateY(10px)',
        transition: 'opacity 0.6s ease, transform 0.6s ease',
      }}
    >
      {/* Keyed by the account: one signed in from another tab gets its own end row — never the last one's unsent
          note, its open field or its picker (the note's words leave with the account, lib/auth signOut). */}
      <CardViewerActions
        key={user?.id ?? ''}
        cardId={cardId}
        cardTitle={cardTitle}
        referenceCardId={referenceCardId}
        author={author}
        tap={tap}
        trailing={trailing}
        translated={translated}
        quoteWords={quoteWords}
        script={script}
      />
    </div>
  );
}
