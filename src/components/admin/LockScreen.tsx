'use client';

import { useEffect, useRef, useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { endLocked, sendPendingLocks, unlockStaff } from '@/api/staffLock';
import { Banner, Button, Icon } from '@/components/ui';
import { useLockedStaff } from '@/hooks/useAdminSession';
import { ADMIN_PATHS } from '@/lib/adminBranches';
import { dropLocked, selectedAdminBranchId, staffKey, type LockedStaff } from '@/lib/adminAuth';
import { cx } from '@/lib/cx';
import { PLACE_KEPT_MS } from '@/lib/idleSignOut';
import { PIN_LENGTH } from '@/lib/staffPin';
import { loadStaffPage, wasShown, type PasswordAsk } from '@/lib/staffSwitch';
import { LoginFrame } from './LoginFrame';
import frame from './AdminLogin.module.css';
import styles from './LockScreen.module.css';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;
/** A lock the server hasn't answered is sent again this often. */
const RESEND_MS = 15_000;

/** The page they go back to: where they were, or Home once that was another shift. */
const pageOf = (person: LockedStaff) =>
  Date.now() - person.at < PLACE_KEPT_MS ? person.path : ADMIN_PATHS.dashboard;

/**
 * The locked staff screen (backend ADR-130): the people signed in on this device, then the PIN of
 * the one who's using it, who goes back to the page they were on. Anyone else signs in with their
 * password. It shows in place of a staff page (AdminAccess), and on the sign-in page.
 */
export function LockScreen({ onPassword }: { onPassword: (ask: PasswordAsk) => void }) {
  const t = useContent('common');
  const people = useLockedStaff();
  const [chosen, setChosen] = useState<string | null>(null);
  // One person: their PIN at once, no name to tap.
  const person =
    people.find((p) => staffKey(p.session.admin) === chosen) ??
    (people.length === 1 ? people[0] : undefined);
  const branchName = people[0]?.branchName;

  useEffect(() => {
    const send = () => sendPendingLocks(people);
    const timer = setInterval(send, RESEND_MS);
    window.addEventListener('online', send);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', send);
    };
  }, [people]);

  return (
    <LoginFrame compact>
      <header className={frame.intro}>
        <h1 className={frame.title}>
          {branchName ? t('adminLock.title', { branch: branchName }) : t('adminLock.titlePlain')}
        </h1>
        <p className={frame.subtitle}>
          {person
            ? t('adminLock.typePin', { name: person.session.admin.name })
            : t('adminLock.who')}
        </p>
      </header>
      {person ? (
        <PinPad
          key={staffKey(person.session.admin)}
          person={person}
          onBack={people.length > 1 ? () => setChosen(null) : undefined}
          onPassword={onPassword}
        />
      ) : (
        <ul className={styles.people}>
          {people.map(({ session: { admin } }) => (
            <li key={staffKey(admin)}>
              <button
                type="button"
                className={styles.person}
                onClick={() => setChosen(staffKey(admin))}
              >
                <span className={styles.avatar} aria-hidden="true">
                  {admin.name.charAt(0).toUpperCase()}
                </span>
                <span className={styles.personText}>
                  <span className={styles.name}>{admin.name}</span>
                  {people.filter((p) => p.session.admin.name === admin.name).length > 1 && (
                    <span className={styles.email}>{admin.email}</span>
                  )}
                </span>
                <Icon name="chev" size="xs" className={styles.chev} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" block className={styles.other} onClick={() => onPassword({})}>
        {t('adminLock.other')}
      </Button>
    </LoginFrame>
  );
}

function PinPad({
  person,
  onBack,
  onPassword,
}: {
  person: LockedStaff;
  /** To the names, when there are others. */
  onBack: (() => void) | undefined;
  onPassword: (ask: PasswordAsk) => void;
}) {
  const t = useContent('common');
  const { admin, token } = person.session;
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const padRef = useRef<HTMLDivElement>(null);
  useEffect(() => padRef.current?.focus(), []);

  /** Their sign-in is over: the password, with their email filled in. */
  const toPassword = (reason: PasswordAsk['reason']) => {
    onPassword({ identity: admin.email, reason });
    dropLocked(staffKey(admin));
  };

  const open = async (typed: string) => {
    setBusy(true);
    try {
      await unlockStaff(person, typed, () => {
        const { pathname, search } = window.location;
        const to = pageOf(person);
        const here = to === `${pathname}${search}` && person.branch === selectedAdminBranchId();
        // Their own page still here in this tab: it just shows again. Any other loads afresh.
        if (!here || !wasShown(staffKey(admin))) loadStaffPage(to);
      });
    } catch (failure) {
      const left = isApiError(failure, 'wrong_pin') ? failure.body?.attemptsLeft : undefined;
      if (left === 0) return toPassword('tooMany');
      if (isApiError(failure, 'unauthorized')) return toPassword('ended');
      if (isApiError(failure, 'pin_not_set')) {
        // Removed on another device: nothing opens it any more.
        toPassword('ended');
        return endLocked(admin, token);
      }
      setError(
        left ? t.plural('adminLock.wrong', left) : failedMessage(t, failure, t('adminLock.failed')),
      );
      setPin('');
      setBusy(false);
    }
  };

  const type = (digit: string) => {
    if (busy || pin.length >= PIN_LENGTH) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (next.length === PIN_LENGTH) void open(next);
  };
  const erase = () => {
    if (!busy) setPin(pin.slice(0, -1));
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (/^\d$/.test(event.key)) type(event.key);
    else if (event.key === 'Backspace') erase();
    else return;
    event.preventDefault();
  };

  return (
    <div ref={padRef} className={styles.pad} tabIndex={-1} onKeyDown={onKeyDown}>
      <p className={cx(styles.dots, busy && styles.busy)}>
        <span className="visually-hidden" role="status">
          {t.plural('adminLock.typed', pin.length)}
        </span>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span key={i} className={cx(styles.dot, i < pin.length && styles.filled)} aria-hidden />
        ))}
      </p>
      {error && (
        <Banner tone="err" icon="alert" live="assertive">
          {error}
        </Banner>
      )}
      <div className={styles.keys}>
        {DIGITS.map((digit) => (
          <button
            key={digit}
            type="button"
            className={cx(styles.key, digit === '0' && styles.zero)}
            onClick={() => type(digit)}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          className={cx(styles.key, styles.erase)}
          aria-label={t('adminLock.delete')}
          onClick={erase}
        >
          <Icon name="back" size="sm" />
        </button>
      </div>
      <div className={styles.links}>
        {onBack && (
          <button type="button" className={styles.link} onClick={onBack}>
            {t('adminLock.back')}
          </button>
        )}
        <button
          type="button"
          className={styles.link}
          onClick={() => onPassword({ identity: admin.email })}
        >
          {t('adminLock.forgot')}
        </button>
        <button type="button" className={styles.link} onClick={() => endLocked(admin, token)}>
          {t('adminLock.signOut', { name: admin.name })}
        </button>
      </div>
    </div>
  );
}
