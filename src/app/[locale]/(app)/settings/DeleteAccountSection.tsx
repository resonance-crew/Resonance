'use client';

import { useState, type CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { OrganicButton } from '@/components/atoms/OrganicButton/OrganicButton';
import { Icon } from '@/components/atoms/Icon';
import { ConfirmModal } from '@/components/molecules/ConfirmModal/ConfirmModal';
import { useAuth } from '@/components/providers/AuthProvider';
import { downloadMyData, scheduleMyAccountDeletion } from '@/lib/account/client';
import { DELETION_GRACE_DAYS } from '@/lib/account/constants';
import { hasAppleToken, revokeAppleToken } from '@/lib/auth/firebase/appleToken';
import { playgroundOn } from '@/lib/playground/flag';
import styles from './DeleteAccountSection.module.css';

/**
 * Settings → 刪除帳號. Offers the backup download first, then schedules the
 * deletion (7-day grace), signs the person out and lands them on sign-in with
 * a note that signing back in cancels it. An account that signs in with Apple
 * confirms in Apple's window first, which revokes its Apple token (App Store
 * 5.1.1(v), lib/auth/firebase/appleToken); closing that window schedules
 * nothing.
 */
export function DeleteAccountSection() {
  const t = useTranslations('settings.delete');
  const tActions = useTranslations('me.actions');
  const locale = useLocale();
  const auth = useAuth();
  const [confirming, setConfirming] = useState(false);
  /** The account signs in with Apple (read as the dialog opens). */
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(false);
  /** The browser blocked Apple's window: said in the dialog, which stays for another tap. */
  const [appleBlocked, setAppleBlocked] = useState(false);

  const purgeDate = new Date(Date.now() + DELETION_GRACE_DAYS * 86_400_000).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  async function exportData() {
    if (exporting) return;
    setExporting(true);
    setError(false);
    try {
      await downloadMyData();
    } catch {
      setError(true);
    } finally {
      setExporting(false);
    }
  }

  function openConfirm() {
    setApple(hasAppleToken());
    setAppleBlocked(false);
    setConfirming(true);
  }

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError(false);
    setAppleBlocked(false);
    try {
      // Apple's window opens straight from this click (no await before it) — and
      // before the deletion, which revokes the session the revocation is made with.
      const revocation = await revokeAppleToken(locale);
      if (revocation === 'cancelled' || revocation === 'blocked') {
        setBusy(false);
        setAppleBlocked(revocation === 'blocked');
        return;
      }
      await scheduleMyAccountDeletion();
      await auth.signOut().catch(() => {});
      window.location.href = `/${locale}/signin?notice=deletion-scheduled`;
    } catch {
      setBusy(false);
      setConfirming(false);
      setError(true);
    }
  }

  const muted = { color: 'var(--color-text-muted)', fontSize: 14, lineHeight: 1.65 } as const;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: 20 }}>{t('title')}</h3>
      {/* The playground signs in with production's accounts: deleting one there would sign it out of the apps too
          (POST /api/account/deletion answers 403 there), so it only says where to do it. */}
      {playgroundOn() ? (
        <PlaygroundDeleteElsewhere style={muted} />
      ) : (
        <>
          <p style={muted}>{t('warn')}</p>
          <p style={muted}>{t('exportHint')}</p>
          {/* Two pills of one height: the backup in the secondary peach, and the
              way into the deletion in the red tint — it only opens the dialog,
              whose confirm is the solid red. */}
          <div className={styles.actions}>
            <OrganicButton variant="tonal" onClick={() => void exportData()} loading={exporting}>
              <Icon name="document" size={16} />
              {t('export')}
            </OrganicButton>
            <OrganicButton variant="dangerTonal" onClick={openConfirm}>
              <Icon name="trash" size={16} />
              {t('button')}
            </OrganicButton>
          </div>
          {error && (
            <p role="alert" style={{ color: 'var(--color-danger)', fontSize: 13 }}>
              {t('error')}
            </p>
          )}
          <ConfirmModal
            open={confirming}
            title={t('confirmTitle')}
            body={t(apple ? 'confirmBodyApple' : 'confirmBody', { date: purgeDate })}
            cancelLabel={t('cancel')}
            confirmLabel={t('confirm')}
            workingLabel={tActions('delete')}
            onCancel={() => setConfirming(false)}
            onConfirm={() => void confirmDelete()}
            busy={busy}
            error={appleBlocked ? t('appleBlocked') : null}
            destructive
            seed={73}
          />
        </>
      )}
    </div>
  );
}

/** The playground's words: a component of its own, so only the playground asks for its namespace. */
function PlaygroundDeleteElsewhere({ style }: { style: CSSProperties }) {
  const t = useTranslations('playground');
  return <p style={style}>{t('settings.deleteElsewhere')}</p>;
}
