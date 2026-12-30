'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useContent } from '@/api/hooks';
import { Icon, type IconName } from '@/components/ui';
import { ADMIN_PATHS } from '@/lib/adminBranches';
import {
  isOwner,
  menuFor,
  navFor,
  navGroups,
  shownNavId,
  type AdminNavId,
  type AdminNavItem,
  type NavCounts,
} from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from './AdminWorkspace';
import { BranchStatusControl } from './BranchStatusControl';
import { NavBadge } from './NavBadge';
import styles from './Sidebar.module.css';

/** Locking this screen, and the PIN that opens it (backend ADR-130). */
export interface LockControls {
  pinSet: boolean;
  /** Locks it; asks for a PIN first when there's none. */
  onLock: () => void;
  onPin: () => void;
}

export interface SidebarProps {
  active: AdminNavId | undefined;
  counts: NavCounts;
  /** The branch's local time ("7:42 PM"); null until known. */
  time: string | null;
  adminName: string | undefined;
  onSwitchBranch: () => void;
  /** Absent for those who can't have a PIN. */
  lock?: LockControls;
  onChangePassword: () => void;
  onSignOut: () => void;
}

/**
 * The desktop navigation (1024px and up): brand, current branch, then the pages — Home, the
 * groups under small headings (Service, Money, Manage), Settings at the foot — and, always in
 * view, the signed-in admin (their PIN, Change password and Sign out in a menu) and Lock screen.
 */
export function Sidebar({
  active,
  counts,
  time,
  adminName,
  onSwitchBranch,
  lock,
  onChangePassword,
  onSignOut,
}: SidebarProps) {
  const t = useContent('common');
  const { branch, brand, canSwitch, can, isOff } = useAdminWorkspace();
  const pages = menuFor(navFor(can, isOff), isOwner(can));
  // A page opened from another (Sales, from Reports) marks that one.
  const shown = shownNavId(pages, active);
  const home = pages.filter((item) => item.group === 'home');
  const settings = pages.filter((item) => item.group === 'settings');
  const link = (item: AdminNavItem) => (
    <li key={item.id}>
      <Link
        href={item.href}
        className={cx(styles.link, shown === item.id && styles.active)}
        aria-current={shown === item.id ? (shown === active ? 'page' : 'true') : undefined}
      >
        <Icon name={item.icon} size="sm" />
        <span className={styles.label}>{t(`adminShell.nav.${item.id}`)}</span>
        {item.badge && (
          <NavBadge id={item.id} count={item.badge(counts)} className={styles.badge} />
        )}
      </Link>
    </li>
  );

  return (
    <aside className={styles.sidebar}>
      <Link
        href={ADMIN_PATHS.dashboard}
        className={styles.brand}
        aria-label={t('adminShell.homeLink', { name: brand })}
      >
        <span className={styles.mark} aria-hidden="true">
          <Icon name="olive" size="md" />
        </span>
        <span className={styles.brandText}>
          <span className={styles.brandName}>{brand}</span>
          <span className={styles.descriptor}>{t('adminShell.descriptor')}</span>
        </span>
      </Link>

      <section className={styles.branch} aria-label={t('adminShell.branch.label')}>
        <p className={styles.branchName}>{branch.shortName}</p>
        <p className={styles.branchMeta}>
          <BranchStatusControl onDark />
          {time && (
            <span className={styles.time}>
              <span className="visually-hidden">{t('adminShell.branch.timeLabel', { time })}</span>
            </span>
          )}
        </p>
        {/* <p className={styles.city}>{branch.city}</p> */}
        {canSwitch && (
          <button type="button" className={styles.switch} onClick={onSwitchBranch}>
            <Icon name="swap" size="xs" />
            {t('adminShell.branch.switch')}
          </button>
        )}
      </section>

      <nav className={styles.nav} aria-label={t('adminShell.nav.label')}>
        {home.length > 0 && <ul>{home.map(link)}</ul>}
        {navGroups(pages).map(({ group, items }) => (
          <section key={group} className={styles.group} aria-labelledby={`nav-${group}`}>
            {/* A label, not a heading: the page's own headings stay the page's. */}
            <p id={`nav-${group}`} className={styles.groupTitle}>
              {t(`adminShell.nav.groups.${group}`)}
            </p>
            <ul>{items.map(link)}</ul>
          </section>
        ))}
        {settings.length > 0 && <ul className={styles.foot}>{settings.map(link)}</ul>}
      </nav>

      {(adminName || lock) && (
        <div className={styles.account}>
          <AccountMenu
            name={adminName}
            lock={lock}
            onChangePassword={onChangePassword}
            onSignOut={onSignOut}
          />
          {lock && (
            <button
              type="button"
              className={styles.lockButton}
              onClick={lock.onLock}
              aria-label={t('adminShell.account.lock')}
              title={t('adminShell.account.lock')}
            >
              <Icon name="lock" size="sm" />
              {t('adminShell.account.lockShort')}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

/**
 * My account, under the person's name at the foot: their PIN, Change password and Sign out, in a
 * small menu above it. Escape, a tap elsewhere or picking one closes it.
 */
function AccountMenu({
  name,
  lock,
  onChangePassword,
  onSignOut,
}: {
  name: string | undefined;
  lock?: LockControls;
  onChangePassword: () => void;
  onSignOut: () => void;
}) {
  const t = useContent('common');
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('focusin', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const item = (icon: IconName, label: string, onPick: () => void) => (
    <li>
      <button
        type="button"
        className={styles.accountItem}
        onClick={() => {
          setOpen(false);
          onPick();
        }}
      >
        <Icon name={icon} size="sm" />
        {label}
      </button>
    </li>
  );

  return (
    <div ref={root} className={styles.accountMenu}>
      {open && (
        <ul id={id} className={styles.accountItems} aria-label={t('adminShell.account.mine')}>
          {lock &&
            item(
              'shield',
              t(lock.pinSet ? 'adminShell.account.pinChange' : 'adminShell.account.pin'),
              lock.onPin,
            )}
          {item('pencil', t('adminShell.account.password'), onChangePassword)}
          {item('logout', t('adminShell.account.signOut'), onSignOut)}
        </ul>
      )}
      <button
        ref={button}
        type="button"
        className={styles.who}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.avatar} aria-hidden="true">
          {(name ?? t('adminShell.account.mine')).charAt(0).toUpperCase()}
        </span>
        <span className="visually-hidden">
          {t('adminShell.account.mine')}
          {name && `. ${t('adminShell.account.label', { name })}`}
        </span>
        <span className={styles.name} aria-hidden="true">
          {name ?? t('adminShell.account.mine')}
        </span>
        <Icon name="chevd" size="xs" className={cx(styles.turn, open && styles.turned)} />
      </button>
    </div>
  );
}
