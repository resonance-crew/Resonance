'use client';

import { useTranslations } from 'next-intl';
import { TagPill } from '@/components/atoms/TagPill/TagPill';

/** The quiet 「測試版」 / Playground pill (ui-spec §1): the tonal button's face and ink, a small outlined tag. */
export function PlaygroundPill() {
  const t = useTranslations('playground');
  return (
    <TagPill size="sm" outlined color="var(--button-tonal)" ink="var(--button-on-tonal)">
      {t('marker')}
    </TagPill>
  );
}
