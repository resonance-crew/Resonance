'use client';

import { onScrollPassive } from '@/lib/design/scrollFrame';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ResonanceIcon } from '@/components/atoms/ResonanceIcon/ResonanceIcon';
import { HamburgerIcon } from '@/components/atoms/HamburgerIcon/HamburgerIcon';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { useAppChrome } from '@/components/providers/AppChrome';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { Link, usePathname } from '@/i18n/navigation';
import { NotificationBell } from './NotificationBell';
import { MessagesEntry } from './MessagesEntry';
import { WriteEntry } from './WriteEntry';
import { AppMobileNavModal } from './AppMobileNavModal';
import { Subnavbar } from './Subnavbar';
import { HeaderBar } from './HeaderBar';
import { HeaderChrome, HEADER_BODY_H, HEADER_OVERLAY_ID, HEADER_TOTAL_H } from './HeaderChrome';
import { PlaygroundBadge, PlaygroundMarker } from '@/components/playground/PlaygroundMarker';
import styles from './AppHeader.module.css';

export interface AppHeaderProps {
  user: {
    initials: string;
    handle: string;
    accentColor: string;
    avatarUrl?: string;
    avatarSeed?: string;
  };
  /** Whether a viewer is signed in. When false the account slot shows 登入. */
  signedIn?: boolean;
  /**
   * Whether client auth has resolved. While false we render no account
   * controls, so the avatar/登入 toggle never flashes the wrong state.
   */
  authReady?: boolean;
  activeKey?: 'home' | 'me' | 'write';
}

/** A page's name in the brand slot longer than this many characters steps its size down on a phone (AppHeader.module.css). */
const LONG_TITLE = 10;

export function AppHeader({ user, signedIn = true, authReady = true, activeKey }: AppHeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Phone or wide is the module CSS's to decide (720px; the thread's 900px):
  // the server's HTML is then already right. This only closes the menu.
  const isMobile = useIsMobile(720);
  const tNav = useTranslations('app.nav');
  const { mobileHeader } = useAppChrome();
  const pathname = usePathname();
  // The messages surface borrows the brand slot as its page title — the
  // two-pane layout owns the full height, so no in-page heading exists.
  const onMessages = pathname === '/messages' || pathname.startsWith('/messages/');
  const onThread = pathname.startsWith('/messages/');
  // So does the bell's own page (round 23 §4: what a phone's bell opens, as the apps' 通知 tab).
  const onNotifications = pathname === '/notifications';
  // So does Settings on a phone (as the apps' bars do): its menu then starts
  // with the first row, the page's own heading kept for screen readers only.
  // Wider, the page's heading stands over its side nav and the brand stays.
  const onSettings = pathname === '/settings';
  // A page's own name in the slot, as a phone shows it. A long one (English "Notifications") steps its size down
  // at a phone's width so the glyphs beside it never move (the module CSS): the slot was drawn for a word of the
  // brand's own length — 私訊, 通知, Messages and Settings stand as they always have.
  const pageTitle = onMessages ? tNav('messages') : onNotifications ? tNav('notifications') : onSettings ? tNav('settings') : null;
  const longTitle = pageTitle != null && [...pageTitle].length > LONG_TITLE;
  // Pages that spread across the whole window (the two panes of Messages, the
  // writer and the thought map's workspace) keep the row at the window's
  // edges; every other page's row keeps to the content's column.
  const fullBleed =
    onMessages ||
    pathname === '/write' ||
    pathname.startsWith('/write/') ||
    pathname === '/me/thought-map';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    // passive, and read once a frame at most (the perf audit's W21): a scroll event can come many times a frame
    const off = onScrollPassive(onScroll);
    onScroll();
    return off;
  }, []);

  useEffect(() => {
    if (!isMobile) setMenuOpen(false);
  }, [isMobile]);

  // Phones open the menu from here; wider screens have the sign-in button or
  // the account dropdown instead (the module CSS hides it there).
  const menuButton = (
    <button
      aria-label={tNav('openMenu')}
      aria-expanded={menuOpen}
      onClick={() => setMenuOpen(true)}
      className={`${styles.menuBtn} ${styles.phoneOnly}`}
      style={{ padding: 6, transform: 'translateY(3px)' }}
    >
      <HamburgerIcon size={22} />
    </button>
  );

  // A page (e.g. a settings detail screen) can claim the header on phones: just
  // a back control + the current screen's title, no brand or account controls.
  if (mobileHeader) {
    return <HeaderBar title={mobileHeader.title} backLabel={tNav('back')} onBack={mobileHeader.onBack} scrolled={scrolled} />;
  }

  return (
    // Single-pane phones give an open conversation the whole screen: the app
    // header steps aside (the module CSS, 900px — MessagesPage's breakpoint)
    // and the thread's own header (back + person) takes over.
    <header className={styles.header} style={{ height: HEADER_TOTAL_H }} data-on-thread={onThread || undefined}>
      <HeaderChrome scrolled={scrolled} splitPen={onMessages} />
      <div id={HEADER_OVERLAY_ID} className={styles.overlay} />

      <div className={styles.row} style={{ height: HEADER_BODY_H }} data-full-bleed={fullBleed || undefined}>
        <Link href="/home" className={styles.logo} data-long-title={longTitle || undefined}>
          <ResonanceIcon size={38} />
          <span className={styles.brand}>
            {/* The playground's badge on a phone (NEXT_PUBLIC_PLAYGROUND only): nothing elsewhere. */}
            <PlaygroundBadge />
            {onMessages ? (
              tNav('messages')
            ) : onNotifications ? (
              tNav('notifications')
            ) : onSettings ? (
              <>
                <span className={styles.brandPhone}>{tNav('settings')}</span>
                <span className={styles.brandWide}>Resonance</span>
              </>
            ) : (
              'Resonance'
            )}
          </span>
        </Link>
        {/* The playground's 「測試版」 from 721 (NEXT_PUBLIC_PLAYGROUND only): nothing elsewhere. Its own end margin
            takes the row's free room, so it stands beside the wordmark and the account keeps the row's end. */}
        <PlaygroundMarker />

        {/* Hold the slot until auth resolves so the avatar/登入 toggle never
            flashes the wrong state on first paint. */}
        {!authReady ? (
          <div className={styles.account} />
        ) : !signedIn ? (
          <div className={styles.account}>
            {/* Desktop: login button visible directly (no hamburger menu).
                Mobile: login lives inside the hamburger modal instead. */}
            <Link href="/signin" className={styles.wideOnly} style={{ textDecoration: 'none' }}>
              <OrganicButton variant="solid" style={{ padding: '9px 22px', fontSize: 14 }}>
                {tNav('signIn')}
              </OrganicButton>
            </Link>
            {/* Signed-out phones still get the menu — the 共振場 entry
                (and the 登入 shortcut) live in the same modal as always. */}
            {menuButton}
          </div>
        ) : (
          <div className={styles.account}>
            <WriteEntry />
            <MessagesEntry />
            <NotificationBell />
            {menuButton}
            <div className={styles.wideOnly}>
              <Subnavbar user={user} />
            </div>
          </div>
        )}
      </div>

      <AppMobileNavModal
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        user={signedIn ? user : undefined}
        activeKey={activeKey}
      />
    </header>
  );
}

