'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useContent } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Icon } from '@/components/ui';
import {
  isOwner,
  navFor,
  shownNavId,
  splitTabs,
  type AdminNavId,
  type NavCounts,
} from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from './AdminWorkspace';
import { NavBadge } from './NavBadge';
import { usePhoneTabs } from './usePhoneTabs';
import type { LockControls } from './Sidebar';
import styles from './MobileNav.module.css';

// Downloaded the first time it opens.
const EditTabsDialog = dynamic(() => import('./EditTabsDialog').then((m) => m.EditTabsDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const loadMore = () => import('./MobileNavMore');
const MobileNavMore = dynamic(() => loadMore().then((m) => m.MobileNavMore), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

export interface MobileNavProps {
  active: AdminNavId | undefined;
  counts: NavCounts;
  adminName: string | undefined;
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
  onSwitchBranch: () => void;
  lock?: LockControls;
  onChangePassword: () => void;
  onSignOut: () => void;
}

/**
 * The phone and tablet navigation (below 1024px): a bottom tab bar with a role's first four pages
 * (a waiter's Home, Tables, Orders, Requests; an owner's Home, Orders, Payments, Reports), and
 * More (a sheet) with the rest as tiles, Switch branch, Lock screen and My account (Edit tabs,
 * the person's own four on this phone, among them).
 */
export function MobileNav({
  active,
  counts,
  adminName,
  moreOpen,
  onMoreOpenChange,
  onSwitchBranch,
  lock,
  onChangePassword,
  onSignOut,
}: MobileNavProps) {
  const t = useContent('common');
  const { can, isOff } = useAdminWorkspace();
  const [chosen] = usePhoneTabs();
  const [editing, setEditing] = useState(false);
  const { tabs, more } = splitTabs(navFor(can, isOff), chosen, isOwner(can));
  // A page opened from another (Sales, from Reports) marks that one.
  const shown = shownNavId([...tabs, ...more], active);
  const inMore = more.some((item) => item.id === shown);
  // A page in More with something waiting (its badge): a dot on More, so it isn't missed.
  const waitingInMore = more.some((item) => (item.badge?.(counts) ?? 0) > 0);
  const close = () => onMoreOpenChange(false);
  // Lock is in More: downloaded ahead, so the screen can be locked without internet.
  const canLock = lock !== undefined;
  useEffect(() => {
    if (canLock) void loadMore().catch(() => undefined);
  }, [canLock]);

  return (
    <>
      <nav className={styles.tabs} aria-label={t('adminShell.nav.label')}>
        <ul>
          {tabs.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className={cx(styles.tab, shown === item.id && styles.active)}
                aria-current={shown === item.id ? (shown === active ? 'page' : 'true') : undefined}
              >
                <span className={styles.iconWrap}>
                  <Icon name={item.icon} size="sm" />
                  {item.badge && (
                    <NavBadge id={item.id} count={item.badge(counts)} className={styles.badge} />
                  )}
                </span>
                <span className={styles.label}>{t(`adminShell.nav.${item.id}`)}</span>
              </Link>
            </li>
          ))}
          <li>
            <button
              type="button"
              className={cx(styles.tab, inMore && styles.active)}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              onClick={() => onMoreOpenChange(true)}
            >
              <span className={styles.iconWrap}>
                <Icon name="dots" size="sm" />
                {waitingInMore && (
                  <span className={styles.moreDot}>
                    <span className="visually-hidden">{t('adminShell.nav.moreWaiting')}</span>
                  </span>
                )}
              </span>
              <span className={styles.label}>{t('adminShell.nav.more')}</span>
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <MobileNavMore
          active={active}
          counts={counts}
          adminName={adminName}
          onClose={close}
          onSwitchBranch={onSwitchBranch}
          onEditTabs={() => setEditing(true)}
          lock={lock}
          onChangePassword={onChangePassword}
          onSignOut={onSignOut}
        />
      )}
      {editing && <EditTabsDialog onClose={() => setEditing(false)} />}
    </>
  );
}
