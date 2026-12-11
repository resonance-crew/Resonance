'use client';

import type { CSSProperties, ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { storyLinkWaveVars } from '@/lib/design/storyLinkWave';
import { useLinkWaveInk } from '@/lib/design/useAppearance';
import styles from './PenLink.module.css';

/**
 * A quiet link in words (「全部題目」, 「登入」): the tonal label's ink with no face of its own, wearing a story link's
 * pen wave under a pointer (FeedMore's). `inline` keeps it in running text; else its hit box is 44 tall.
 */
export function PenLink({ href, children, inline = false, className }: { href: string; children: ReactNode; inline?: boolean; className?: string }) {
  const wave = storyLinkWaveVars(`pen-link:${href}`, useLinkWaveInk()) as CSSProperties;
  return (
    <Link href={href} className={`${styles.link}${inline ? ` ${styles.inline}` : ''}${className ? ` ${className}` : ''}`}>
      <span className={styles.label} style={wave}>
        {children}
      </span>
    </Link>
  );
}
