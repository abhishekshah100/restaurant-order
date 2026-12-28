'use client';

import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import type { KnownGuest } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './KnownGuestCard.module.css';

/**
 * A repeat guest, under their number: "Sita · 4 orders · last on 12 Dec 2026", with Use details
 * and Same as last order where they'd add something. Nothing is filled in without a tap: a
 * mistyped number would bring in somebody else.
 */
export function KnownGuestCard({
  guest,
  onUse,
  used = false,
  again,
  outsideArea = false,
  askAddress = false,
}: {
  guest: KnownGuest;
  /** Fills in what's still empty; left out when there's nothing to fill. */
  onUse?: (() => void) | undefined;
  /** They were filled in: said, to be checked. */
  used?: boolean;
  /** Their last order's dishes that are on the menu now: how many, and onto the pad. */
  again?: { count: number; onAdd: () => void } | undefined;
  /** Their last address is outside today's delivery areas. */
  outsideArea?: boolean;
  /** Reminds staff to ask the caller for the address, not read it out. */
  askAddress?: boolean;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const facts = [
    guest.orders > 0 ? t.plural('adminKnownGuest.orders', guest.orders) : '',
    guest.bookings > 0 ? t.plural('adminKnownGuest.bookings', guest.bookings) : '',
    guest.lastAt ? t('adminKnownGuest.last', { date: clock.date(guest.lastAt) }) : '',
  ].filter(Boolean);

  return (
    <section className={styles.card} aria-label={t('adminKnownGuest.label')}>
      <p className={styles.who} role="status">
        <Icon name="user" size="sm" />
        <span>
          <strong>{guest.name}</strong> · {facts.join(' · ')}
        </span>
      </p>
      {(onUse || again) && (
        <div className={styles.actions}>
          {onUse && (
            <Button size="sm" variant="secondary" iconStart="check" onClick={onUse}>
              {t('adminKnownGuest.use')}
            </Button>
          )}
          {again && (
            <Button size="sm" variant="secondary" iconStart="refresh" onClick={again.onAdd}>
              {t.plural('adminKnownGuest.again', again.count)}
            </Button>
          )}
        </div>
      )}
      {used && <p className={styles.hint}>{t('adminKnownGuest.used')}</p>}
      {outsideArea && <p className={styles.hint}>{t('adminKnownGuest.outsideArea')}</p>}
      {askAddress && <p className={styles.hint}>{t('adminKnownGuest.askAddress')}</p>}
    </section>
  );
}
