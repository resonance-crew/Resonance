'use client';

import { forwardRef, useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { FeedSkeleton } from '@/components/atoms/CardSkeleton/CardSkeleton';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { CardLinkGrid, useFeedColumns } from '@/components/molecules/CardLinkGrid/CardLinkGrid';
import { wordsIn, type PlaygroundOption } from '@/lib/playground/questions';
import type { OptionShare } from '@/lib/playground/shares';
import type { OptionStoriesBody } from '@/lib/playground/types';
import { StoryLayer, playgroundGrid } from './StoryLayer';
import { WriteFromOption } from './WriteFromOption';
import styles from './OptionStories.module.css';

/** Whether an option has any story in either layer. */
export const hasStories = (o: OptionStoriesBody | undefined) => !!o && (o.same.cards.length > 0 || o.near.cards.length > 0);

/**
 * The reader's own option (ui-spec §5.1 with the critique's Must 3): 「你選的」 and the option, then 「跟你一樣的人」
 * when anyone stands there, 「跟這個選項有關的故事」 when any card is near enough, and the write block last — with
 * 「還沒有人把故事放在這裡，你可以是第一個」 above its prompt while no one stands under the option.
 */
export const YourOption = forwardRef<HTMLHeadingElement, { questionId: string; option: PlaygroundOption; stories: OptionStoriesBody }>(function YourOption(
  { questionId, option, stories },
  headingRef,
) {
  const t = useTranslations('playground');
  const locale = useLocale();
  const sameEmpty = stories.same.cards.length === 0;
  return (
    <section id={`o-${option.id}`} className={styles.section} aria-labelledby={`o-${option.id}-h`}>
      <p className={styles.eyebrow}>{t('stories.yourChoice')}</p>
      <h2 id={`o-${option.id}-h`} ref={headingRef} tabIndex={-1} className={styles.yourHeading}>
        {wordsIn(option.text, locale)}
      </h2>
      <div className={styles.layers}>
        {!sameEmpty && <StoryLayer questionId={questionId} optionId={option.id} layer="same" first={stories.same} label={t('stories.same')} />}
        {stories.near.cards.length > 0 && <StoryLayer questionId={questionId} optionId={option.id} layer="near" first={stories.near} label={t('stories.near')} />}
        <WriteFromOption questionId={questionId} option={option} empty={sameEmpty} />
      </div>
    </section>
  );
});

/**
 * Another option (ui-spec §5.2): its words and share, then a preview of one grid row — one card on a phone (the
 * critique's Should 6), two on a tablet, three on a desktop — with 「看更多」 opening the two labelled layers in place.
 * A skipper's expanded option ends with its write block.
 */
export function OtherOption({
  questionId,
  option,
  stories,
  share,
  expanded,
  onExpand,
  withWrite,
  headingRef,
}: {
  questionId: string;
  option: PlaygroundOption;
  stories: OptionStoriesBody | undefined;
  share: string;
  expanded: boolean;
  onExpand: () => void;
  withWrite: boolean;
  headingRef?: (el: HTMLHeadingElement | null) => void;
}) {
  const t = useTranslations('playground');
  const locale = useLocale();
  const cols = useFeedColumns() ?? 1;
  const preview = useMemo(() => {
    if (!stories) return [];
    const seen = new Set<string>();
    return [...stories.same.cards, ...stories.near.cards].filter((c) => !seen.has(c.id) && seen.add(c.id)).slice(0, cols);
  }, [stories, cols]);
  const any = hasStories(stories);
  const grid = playgroundGrid(preview);
  return (
    <section id={`o-${option.id}`} className={styles.other} aria-labelledby={`o-${option.id}-h`}>
      <h3 id={`o-${option.id}-h`} ref={headingRef} tabIndex={-1} className={styles.otherHeading}>
        <span>{wordsIn(option.text, locale)}</span>
        {share && <span className={styles.otherShare}>{share}</span>}
      </h3>
      {!any ? (
        <p className={styles.emptyLine}>{t('stories.emptyOption')}</p>
      ) : expanded && stories ? (
        <div className={styles.layers}>
          {stories.same.cards.length > 0 && <StoryLayer questionId={questionId} optionId={option.id} layer="same" first={stories.same} label={t('stories.same')} />}
          {stories.near.cards.length > 0 && <StoryLayer questionId={questionId} optionId={option.id} layer="near" first={stories.near} label={t('stories.near')} />}
          {withWrite && <WriteFromOption questionId={questionId} option={option} />}
        </div>
      ) : (
        <>
          <div className={styles.preview}>
            <CardLinkGrid cards={grid.cards} authors={grid.authors} seamTop={false} />
          </div>
          <div className={styles.more}>
            <OrganicButton variant="tonal" size="sm" onClick={onExpand}>
              {t('stories.more')}
            </OrganicButton>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Blocks 4 and 5 while the stories load (ui-spec §5.5): every head is known from the questions file, so the heads and
 * the layer label stand where they will be (no share yet: it comes with the data) and only the cards are skeletons — 「跟你一樣的人」 with three under the
 * reader's option, one grid row under each other option — and nothing jumps down when the data comes.
 */
export function StoriesLoading({
  option,
  others,
  othersHeadingId,
  othersHeading,
}: {
  option: PlaygroundOption | undefined;
  others: PlaygroundOption[];
  othersHeadingId: string;
  othersHeading: string;
}) {
  const t = useTranslations('playground');
  const locale = useLocale();
  const cols = useFeedColumns() ?? 1;
  return (
    <>
      {option && (
        <section className={styles.section} aria-busy="true">
          <p className={styles.eyebrow}>{t('stories.yourChoice')}</p>
          <h2 className={styles.yourHeading}>{wordsIn(option.text, locale)}</h2>
          <div className={styles.layers}>
            <div className={styles.layer}>
              <p className={styles.layerLabel}>{t('stories.same')}</p>
              <FeedSkeleton count={3} />
            </div>
          </div>
        </section>
      )}
      <section aria-labelledby={othersHeadingId} aria-busy="true">
        <h2 id={othersHeadingId} className={styles.othersHeading}>
          {othersHeading}
        </h2>
        {others.map((o) => (
          <div key={o.id} className={styles.other}>
            <h3 className={styles.otherHeading}>
              <span>{wordsIn(o.text, locale)}</span>
            </h3>
            <div className={styles.preview}>
              <FeedSkeleton count={cols} />
            </div>
          </div>
        ))}
      </section>
    </>
  );
}

/** An option's share as its heading shows it: 「42%」, 「少數」, or nothing under the threshold. */
export function shareLabel(share: OptionShare | undefined, few: string): string {
  return !share ? '' : 'few' in share ? few : `${share.pct}%`;
}
