'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { playgroundOn } from '@/lib/playground/flag';
import { PlaygroundPill } from './PlaygroundPill';
import styles from './PlaygroundMarker.module.css';

/**
 * The 「測試版」 marker in the header row (ui-spec §1 as the critique's Must 1 moved it): from 721 a pill 12 after the
 * wordmark, a link to /questions — nothing hangs on the bar's line or floats over the page. Nothing where the
 * playground is off.
 */
export function PlaygroundMarker() {
  if (!playgroundOn()) return null;
  return <MarkerLink />;
}

function MarkerLink() {
  const t = useTranslations('playground');
  return (
    <Link href="/questions" className={styles.marker} aria-label={t('markerLabel')}>
      <PlaygroundPill />
    </Link>
  );
}

/**
 * On a phone (≤ 720) the marker is a small badge on the wordmark's top end, inside the row like the bell's count (the
 * owner's call 2, the critique's default): it takes no width and floats over nothing. Part of the wordmark's link
 * (the menu's 「題目」 row is the way to the questions there), so it is only seen, never read twice.
 */
export function PlaygroundBadge() {
  if (!playgroundOn()) return null;
  return <Badge />;
}

function Badge() {
  const t = useTranslations('playground');
  return (
    <span className={styles.badge} aria-hidden>
      {t('marker')}
    </span>
  );
}
