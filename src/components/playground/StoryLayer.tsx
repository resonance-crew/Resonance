'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { CardLinkGrid } from '@/components/molecules/CardLinkGrid/CardLinkGrid';
import { useToast } from '@/components/providers/ToastProvider';
import type { FeedCardBody } from '@/lib/api/v1/schemas';
import { summaryList } from '@/lib/data/summaries';
import { storyPage } from '@/lib/playground/client';
import type { StoryLayerBody } from '@/lib/playground/types';
import styles from './OptionStories.module.css';

/** The playground's cards as the grid draws them: no tags (no AI words on screen, ui-spec §0.1). */
export function playgroundGrid(cards: FeedCardBody[]) {
  return summaryList(cards.map((c) => ({ ...c, tags: [] })));
}

/**
 * One layer of an option's stories (ui-spec §5.1): its label, its first cards, and 「看更多」 pages of 6 appended in
 * place (the new cards rise in, as on the feed). Nothing when the layer is empty: the caller decides what stands
 * in its place.
 */
export function StoryLayer({ questionId, optionId, layer, first, label }: { questionId: string; optionId: string; layer: 'same' | 'near'; first: StoryLayerBody; label?: string }) {
  const t = useTranslations('playground');
  const toast = useToast();
  const [extra, setExtra] = useState<FeedCardBody[]>([]);
  const [more, setMore] = useState(first.more);
  const [loading, setLoading] = useState(false);
  const [enterFrom, setEnterFrom] = useState<number | undefined>(undefined);
  const cards = [...first.cards, ...extra.filter((c) => !first.cards.some((f) => f.id === c.id))];
  if (!cards.length) return null;
  const { cards: gridCards, authors } = playgroundGrid(cards);
  const loadMore = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const page = await storyPage(questionId, optionId, layer, cards.length);
      setEnterFrom(cards.length);
      setExtra((e) => [...e, ...page.cards]);
      setMore(page.more && page.cards.length > 0);
    } catch {
      toast.show({ message: t('toast.shareFailed') });
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className={styles.layer}>
      {label && <p className={styles.layerLabel}>{label}</p>}
      <CardLinkGrid cards={gridCards} authors={authors} seamTop={false} enterFrom={enterFrom} />
      {more && (
        <div className={styles.more}>
          <OrganicButton variant="tonal" size="sm" loading={loading} onClick={loadMore}>
            {t('stories.more')}
          </OrganicButton>
        </div>
      )}
    </div>
  );
}
