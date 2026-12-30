'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useContent } from '@/api/hooks';
import { Dialog, Icon, type IconName } from '@/components/ui';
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
import { BranchStatusControl } from './BranchStatusControl';
import { NavBadge } from './NavBadge';
import { usePhoneTabs } from './usePhoneTabs';
import type { LockControls } from './Sidebar';
import styles from './MobileNav.module.css';

/**
 * The phone navigation's More sheet: who's signed in and where (switch branch), then the pages
 * of the menu not on the bottom bar as icon tiles (Settings last), each with its count, then My
 * account: Edit tabs, the PIN, Change password and Sign out.
 */
export function MobileNavMore({
  active,
  counts,
  adminName,
  onClose: close,
  onSwitchBranch,
  onEditTabs,
  lock,
  onChangePassword,
  onSignOut,
}: {
  active: AdminNavId | undefined;
  counts: NavCounts;
  adminName: string | undefined;
  onClose: () => void;
  onSwitchBranch: () => void;
  onEditTabs: () => void;
  /** Absent for those who can't have a PIN. */
  lock?: LockControls;
  onChangePassword: () => void;
  onSignOut: () => void;
}) {
  const t = useContent('common');
  const { branch, canSwitch, can, isOff } = useAdminWorkspace();
  const [chosen] = usePhoneTabs();
  const { tabs, more } = splitTabs(navFor(can, isOff), chosen, isOwner(can));
  // A page opened from another (Refunds, from Payments) marks that one's tile.
  const shown = shownNavId([...tabs, ...more], active);
  const [accountOpen, setAccountOpen] = useState(false);
  const account = useRef<HTMLElement>(null);
  // Opened at the foot of the sheet: brought into view.
  useEffect(() => {
    if (accountOpen) account.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [accountOpen]);
  const row = (icon: IconName, label: string, onPick: () => void, className?: string) => (
    <button
      type="button"
      className={cx(styles.row, className)}
      onClick={() => {
        close();
        onPick();
      }}
    >
      <span className={styles.rowIcon}>
        <Icon name={icon} size="sm" />
      </span>
      <span className={styles.rowLabel}>{label}</span>
    </button>
  );

  return (
    <Dialog open onClose={close} title={t('adminShell.more.title')} presentation="sheet">
      <div className={styles.sheet}>
        <section className={styles.who} aria-label={t('adminShell.more.branch')}>
          {adminName && (
            <span className={styles.avatar} aria-hidden="true">
              {adminName.charAt(0).toUpperCase()}
            </span>
          )}
          <span className={styles.whoText}>
            {adminName && (
              <span className={styles.whoName}>
                <span className="visually-hidden">
                  {t('adminShell.account.label', { name: adminName })}
                </span>
                <span aria-hidden="true">{adminName}</span>
              </span>
            )}
            <span className={styles.branchName}>
              {t('adminShell.branch.where', { area: branch.shortName, city: branch.city })}
            </span>
            <BranchStatusControl className={styles.branchStatus} />
          </span>
          {canSwitch && (
            <button
              type="button"
              className={styles.switch}
              onClick={() => {
                close();
                onSwitchBranch();
              }}
            >
              <Icon name="swap" size="xs" />
              {t('adminShell.branch.switch')}
            </button>
          )}
        </section>

        {/* First, no scrolling: handing the device over is done in a hurry. */}
        {lock && row('lock', t('adminShell.account.lock'), lock.onLock)}

        <ul className={styles.tiles} aria-label={t('adminShell.more.pages')}>
          {more.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className={cx(styles.tile, shown === item.id && styles.tileActive)}
                aria-current={shown === item.id ? (shown === active ? 'page' : 'true') : undefined}
                onClick={close}
              >
                <span className={styles.tileIcon}>
                  <Icon name={item.icon} size="md" />
                  {item.badge && (
                    <NavBadge id={item.id} count={item.badge(counts)} className={styles.badge} />
                  )}
                </span>
                <span className={styles.tileLabel}>{t(`adminShell.nav.${item.id}`)}</span>
              </Link>
            </li>
          ))}
        </ul>

        {/* The person's own things, seldom needed: behind one row. */}
        <section ref={account} className={styles.accountGroup}>
          <button
            type="button"
            className={styles.row}
            aria-expanded={accountOpen}
            onClick={() => setAccountOpen(!accountOpen)}
          >
            <span className={styles.rowIcon}>
              <Icon name="user" size="sm" />
            </span>
            <span className={styles.rowLabel}>{t('adminShell.account.mine')}</span>
            <Icon name="chevd" size="xs" className={cx(accountOpen && styles.turned)} />
          </button>
          {accountOpen && (
            <>
              {row('sliders', t('adminShell.tabs.edit'), onEditTabs)}
              {lock &&
                row(
                  'shield',
                  t(lock.pinSet ? 'adminShell.account.pinChange' : 'adminShell.account.pin'),
                  lock.onPin,
                )}
              {row('pencil', t('adminShell.account.password'), onChangePassword)}
              {row('logout', t('adminShell.account.signOut'), onSignOut, styles.signOut)}
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
}
