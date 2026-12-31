'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button } from '@/components/ui';
import { useBranchTimes } from '@/hooks/useBranchTimes';
import { dayPeriod } from '@/lib/adminService';
import { cx } from '@/lib/cx';
import { firstName } from '@/lib/service';
import type { Dish } from '@/types/menu';
import { useSoldOut } from '../menu/useSoldOut';
import { CounterSaleButton } from '../orderPad/CounterSaleButton';
import type { PadTarget } from '../orderPad/padTarget';
import { PhoneOrderButton } from '../orderPad/PhoneOrderButton';
import type { EditorTarget } from '../reservations/ReservationEditor';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { ShiftControl } from './ShiftControl';
import { useOwnShifts } from './useOwnShifts';
import styles from './HomeHeader.module.css';

// Popups: each downloaded the first time it opens.
const SoldOutSheet = dynamic(() => import('./SoldOutSheet').then((m) => m.SoldOutSheet), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const AvailabilityDialog = dynamic(
  () => import('../menu/AvailabilityDialog').then((m) => m.AvailabilityDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const TablePickDialog = dynamic(() => import('./TablePickDialog').then((m) => m.TablePickDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const OrderPad = dynamic(() => import('../orderPad/OrderPad').then((m) => m.OrderPad), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const ReservationEditor = dynamic(
  () => import('../reservations/ReservationEditor').then((m) => m.ReservationEditor),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/**
 * The top of the waiter home: today's date, "Good evening, Abhishek", when it opens again while
 * closed, and the quick actions this person may use: New order (pick a table, then the
 * order pad), Counter sale (a customer who buys and pays at the counter), Phone order (takeaway or
 * delivery for a customer who called), New reservation, and
 * Mark sold out (a tap on the dish that ran out).
 */
export function HomeHeader({ now, adminName }: { now: Date | null; adminName?: string }) {
  const t = useContent('common');
  const { branch, region, clock, can, isOff } = useAdminWorkspace();
  const times = useBranchTimes(region);
  const ownShifts = useOwnShifts();
  const [picking, setPicking] = useState(false);
  const [pad, setPad] = useState<PadTarget | null>(null);
  const [booking, setBooking] = useState<EditorTarget | null>(null);
  const [soldOut, setSoldOut] = useState(false);
  /** A dish whose availability is being changed: how long it's sold out, or back on. */
  const [changing, setChanging] = useState<{ dish: Dish; until?: boolean } | null>(null);
  const setAvailability = useSoldOut((dish) => setChanging({ dish, until: true }));
  const greeting = now ? t(`adminHome.greeting.${dayPeriod(now, branch.timezone)}`) : null;
  const name = adminName ? firstName(adminName) : '';

  // Closed: when it opens again. Open: no "Taking orders till…" for now (a staff Open runs to
  // midnight, which read as the closing time).
  let service: string | null = null;
  if (!times?.ordersUntil && times?.opensAt) {
    service = t('adminHome.header.closed', { when: times.opensIn || times.opensAt });
  }
  const closed = !times?.ordersUntil;

  const canOrder = can('orders.take');
  // New booking only where the package has reservations.
  const canBook = can('reservations.manage') && !isOff('reservations');
  const canSoldOut = can('menu.availability.update');

  return (
    <header className={styles.header}>
      <div className={styles.greeting}>
        {now && <p className={styles.date}>{clock.date(now)}</p>}
        <h1 className={styles.title}>
          {greeting && (name ? t('adminHome.greeting.named', { greeting, name }) : greeting)}
        </h1>
        <div className={styles.status}>
          {service && (
            <p className={cx(styles.service, closed && styles.closed)}>
              <span className={styles.dot} aria-hidden="true" />
              {service}
            </p>
          )}
          {ownShifts && <ShiftControl />}
        </div>
      </div>
      {(canOrder || canBook || canSoldOut) && (
        <div className={styles.actions} role="group" aria-label={t('adminHome.header.actions')}>
          {canOrder && (
            <Button size="sm" iconStart="plus" onClick={() => setPicking(true)}>
              {t('adminHome.header.newOrder')}
            </Button>
          )}
          <CounterSaleButton />
          <PhoneOrderButton />
          {canBook && (
            <Button
              size="sm"
              variant="secondary"
              iconStart="calendar"
              onClick={() => setBooking({ kind: 'new' })}
            >
              {t('adminHome.header.newReservation')}
            </Button>
          )}
          {canSoldOut && (
            <Button size="sm" variant="secondary" iconStart="xc" onClick={() => setSoldOut(true)}>
              {t('adminHome.header.soldOut')}
            </Button>
          )}
        </div>
      )}
      {picking && (
        <TablePickDialog
          onClose={() => setPicking(false)}
          onPick={(table) => {
            setPicking(false);
            setPad({ kind: 'new', table });
          }}
        />
      )}
      {pad && <OrderPad target={pad} onClose={() => setPad(null)} />}
      {booking && <ReservationEditor target={booking} onClose={() => setBooking(null)} />}
      {soldOut && (
        <SoldOutSheet
          onClose={() => setSoldOut(false)}
          onChange={setAvailability}
          onOpen={(dish) => {
            setSoldOut(false);
            setChanging({ dish });
          }}
        />
      )}
      {changing && (
        <AvailabilityDialog
          dish={changing.dish}
          initial={changing.until ? 'soldOutUntil' : undefined}
          onClose={() => setChanging(null)}
        />
      )}
    </header>
  );
}
