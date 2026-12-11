'use client';

import { useEffect } from 'react';
import { AppHeader } from '@/components/sections/AppHeader/AppHeader';
import { AppChromeProvider } from '@/components/providers/AppChrome';
import { AccountDeletionNotice } from '@/components/molecules/AccountDeletionNotice/AccountDeletionNotice';
import { useAuth, useSessionReady } from '@/components/providers/AuthProvider';
import { ToastProvider } from '@/components/providers/ToastProvider';
import { useMyProfile } from '@/lib/data/hooks';
import { useRouter, usePathname } from '@/i18n/navigation';
import { nextQuery } from '@/lib/auth/nextPath';
import { needsProfile, signupProfileQuery } from '@/lib/auth/afterSignIn';
import { playgroundOn } from '@/lib/playground/flag';
import { LEGACY_AVATAR_COLOR } from '@/lib/design/avatarColors';

const PLACEHOLDER_USER = {
  initials: '··',
  handle: '',
  accentColor: LEGACY_AVATAR_COLOR,
};

// Routes a logged-out visitor may view (public cards & profiles). Everything
// else under (app) — writing, the card box, settings — still requires sign-in.
// Paths are locale-stripped (next-intl usePathname), e.g. "/home", "/card/abc".
// The playground's questions (NEXT_PUBLIC_PLAYGROUND only) are read and answered signed out too: the answers stay on
// the device until sign-in (docs/playground/journey.md §5).
const PUBLIC_PREFIXES = ['/home', '/card', '/u', ...(playgroundOn() ? ['/questions'] : [])];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Client shell for the authenticated (app) area. Replaces the former
 * admin-SDK auth check in the server layout: middleware already gates on the
 * session-cookie's presence, so here we only resolve the viewer client-side
 * and route to /signin (no auth) or /signup (authed but no profile yet, or
 * one without a pen name: reaching anyone takes one, and onboarding names
 * such a profile — POST /api/v1/me, createProfile).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user: authUser, loading } = useAuth();
  const sessionReady = useSessionReady();
  const { data: profile, isLoading: profileLoading } = useMyProfile();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (!authUser) {
      // Logged-out visitors may stay on public routes; gate the rest.
      if (!isPublicPath(pathname)) router.replace(`/signin${nextQuery(pathname)}`);
      return;
    }
    // Authenticated but no profile document yet, or one that never got a pen name → finish onboarding:
    // straight to the profile step, then back to this page — or, from the feed, on to a first card
    // (the sign-up's own next step), whose way out returns to the feed.
    if (!profileLoading && (profile === null || (profile && needsProfile(profile.handle)))) {
      const here = pathname === '/home' ? null : window.location.pathname + window.location.search;
      router.replace(`/signup${signupProfileQuery(here)}`);
    }
  }, [loading, authUser, profileLoading, profile, pathname, router]);

  // Full-bleed workspaces (the thought map and the draft editor beside it)
  // own the whole viewport: no header. The writer
  // stands its own bar (back + title) where the header would be; the thought
  // map has a Back control floating over it.
  const writer = pathname === '/write' || pathname.startsWith('/write/');
  const bareChrome = writer || pathname === '/me/thought-map';

  const headerUser = profile
    ? {
        initials: profile.initials,
        handle: profile.handle,
        accentColor: profile.accentColor,
        avatarUrl: profile.avatarUrl,
        avatarSeed: profile.avatarSeed,
      }
    : PLACEHOLDER_USER;

  // The one toast (useToast) is drawn after <main>, and outlives a page's router.replace.
  return (
    <AppChromeProvider>
      <ToastProvider>
        {!bareChrome && <AppHeader user={headerUser} signedIn={!!authUser} authReady={!loading} />}
        <main style={{ minHeight: '100vh' }}>{children}</main>
        {/* The banner's status comes from a cookie-authenticated /api route. */}
        {authUser && sessionReady && <AccountDeletionNotice />}
      </ToastProvider>
    </AppChromeProvider>
  );
}
