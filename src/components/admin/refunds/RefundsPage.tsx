'use client';

import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import {
  branchOrderQuery,
  useBranchOrder,
  useBranchOrders,
  useContent,
  usePaymentHistory,
} from '@/api/hooks';
import { useRefundReceived } from '@/api/mutations';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Chip, Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminToken } from '@/hooks/useAdminSession';
import { useNow } from '@/hooks/useNow';
import { cx } from '@/lib/cx';
import {
  daysBefore,
  firstDay,
  ordersFilter,
  shiftDay,
  withPlanHistory,
  type DayRange,
} from '@/lib/dayRange';
import {
  filterRefunds,
  isLateRefund,
  reasonTotals,
  refundEntriesOf,
  refundsEntries,
  refundsSummary,
  type RefundsEntry,
  type RefundsFilters,
} from '@/lib/refundsReport';
import type { Order } from '@/types/order';
import { DateRangeFilter } from '../DateRangeFilter';
import { toLine } from '../payments/historyLines';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { OrderPicker } from './OrderPicker';
import { RefundsByDay } from './RefundsByDay';
import { ALL_REFUNDS, RefundsFilterBar } from './RefundsFilterBar';
import { RefundsReasons } from './RefundsReasons';
import { RefundsTiles } from './RefundsTiles';
import { RefundsWaiting } from './RefundsWaiting';
import styles from './RefundsPage.module.css';

const RefundDialog = dynamic(() => import('../payments/RefundDialog').then((m) => m.RefundDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const OrderDetailDialog = dynamic(
  () => import('../orders/OrderDetailDialog').then((m) => m.OrderDetailDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

const RANGES = ['today', 'week', 'month', 'custom'] as const;
type RangeId = (typeof RANGES)[number];
/** A busy month's refunds, read at once. */
const REFUNDS_PAGE = 1000;
/** Online refunds still on their way are looked for this far back, whatever days are shown. */
const WAITING_DAYS = 30;

/** The days a quick range covers, from today (the branch's). */
const daysOf = (range: Exclude<RangeId, 'custom'>, today: string): DayRange =>
  range === 'today'
    ? { from: today, to: today }
    : range === 'week'
      ? { from: shiftDay(today, -6), to: today }
      : { from: `${today.slice(0, 8)}01`, to: today };

type Open =
  | { kind: 'pick'; action: 'refund' | 'cancel' }
  | { kind: 'refund'; order: Order }
  | { kind: 'cancel'; order: Order }
  | { kind: 'view'; order: Order }
  | null;

/**
 * /admin/dashboard/refunds/: refunds and cancellations. Refund an order and Cancel an order at
 * the top (pick the order, then the same window Orders and Payments use). Today, the last 7
 * days, this month or days picked: money given back (refunds on the day they were given, from
 * the payments), orders cancelled (on the day of the order), online refunds still on the way
 * (Guest got it once the guest has the money), why, and every one by day, with All / Refunds /
 * Cancellations, a search, and More filters (reason, who gave it back). Money given back is
 * compared with the same number of days just before (up to the same time while today is among
 * them, ADR-117); online refunds on their way are every one
 * from the last 30 days (late after 7); a row opens its order.
 */
export function RefundsPage() {
  const t = useContent('common');
  const { branch, clock, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const now = useNow();
  const today = clock.dayKey(now ?? new Date());
  const [range, setRange] = useState<RangeId>('week');
  const [custom, setCustom] = useState<DayRange>({ from: shiftDay(today, -6), to: today });
  const days = range === 'custom' ? custom : daysOf(range, today);
  // The package's History days: the first day the server reads (null: no limit).
  const planDays = branch.plan?.limits.reportDays ?? null;
  const first = planDays === null ? null : firstDay(today, withPlanHistory(undefined, planDays));
  const within = (day: string) => first === null || day >= first;
  const waitingFrom = shiftDay(today, -(WAITING_DAYS - 1));
  const [filters, setFilters] = useState<RefundsFilters>(ALL_REFUNDS);
  const [moreFilters, setMoreFilters] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const refunds = usePaymentHistory(branch.id, {
    from: days.from,
    to: days.to,
    kind: 'refunds',
    limit: REFUNDS_PAGE,
    // With the same number of days just before, to compare; not past the History days.
    ...(within(daysBefore(days).from) ? { compare: 1 as const } : {}),
  });
  const orders = useBranchOrders(branch.id, ordersFilter(days, today), days.to === today);
  // Every online refund still on its way (not only the days shown): a late one isn't missed.
  const waiting = usePaymentHistory(branch.id, {
    from: within(waitingFrom) ? waitingFrom : (first ?? waitingFrom),
    to: today,
    kind: 'refunds',
    limit: REFUNDS_PAGE,
  });
  // Try again after a failed read. (After a refund, a cancellation or a refund received, what
  // changed is read again by the central list, api/refreshAfter.)
  const retry = () => {
    void refunds.refetch();
    void orders.refetch();
    void waiting.refetch();
  };
  // A row opens its order (read first: refunded orders can be from days before).
  const token = useAdminToken();
  const queryClient = useQueryClient();
  const [openingId, setOpeningId] = useState<string | null>(null);
  // Kept fresh while it's open (a refund given from it shows at once).
  const viewed = useBranchOrder(branch.id, open?.kind === 'view' ? open.order.id : null);
  const openOrder = async (orderId: string) => {
    setOpeningId(orderId);
    try {
      const order = await queryClient.fetchQuery(branchOrderQuery(token, branch.id, orderId));
      setOpen({ kind: 'view', order });
    } catch {
      showToast(t('adminRefunds.list.openFailed'), { tone: 'error' });
    } finally {
      setOpeningId(null);
    }
  };
  const late = (e: RefundsEntry) => isLateRefund(e, now ?? new Date());

  const received = useRefundReceived();
  const markReceived = (e: RefundsEntry) =>
    e.kind === 'refund' &&
    received.mutate(
      { branchId: branch.id, orderId: e.order.id, seq: e.seq },
      {
        onSuccess: () => {
          showToast(t('adminRefunds.pending.receivedToast', { order: e.order.id }), {
            tone: 'success',
          });
        },
        onError: () => showToast(t('adminRefunds.pending.failed'), { tone: 'error' }),
      },
    );

  let content;
  if (refunds.isError || orders.isError) {
    content = (
      <div className={styles.card}>
        <p>{t('adminRefunds.failed')}</p>
        <Button variant="secondary" onClick={retry}>
          {t('adminRefunds.retry')}
        </Button>
      </div>
    );
  } else if (!refunds.data || !orders.data) {
    content = (
      <p className={styles.muted} aria-busy="true">
        {t('adminRefunds.loading')}
      </p>
    );
  } else {
    const lines = refunds.data.pages.flatMap((p) => p.transactions).map(toLine);
    const entries = refundsEntries(lines, orders.data.orders, {
      guest: t('adminRefunds.reasons.guest'),
      ranOut: t('adminRefunds.reasons.ranOut'),
    });
    const summary = refundsSummary(entries);
    const reasons = reasonTotals(entries);
    // Every online refund on its way from the last 30 days (the days shown, until that's read).
    const pending = waiting.data
      ? refundEntriesOf(waiting.data.pages.flatMap((p) => p.transactions).map(toLine)).filter(
          (e) => e.pending,
        )
      : entries.filter((e) => e.kind === 'refund' && e.pending);
    const lateCount = pending.filter(late).length;
    const shown = filterRefunds(entries, filters);
    content = (
      <>
        <RefundsTiles
          summary={summary}
          previous={refunds.data.pages[0]?.previous}
          pending={pending}
          lateCount={lateCount}
        />
        {pending.length > 0 && (
          <RefundsWaiting
            pending={pending}
            late={late}
            receivingOrderId={received.isPending ? received.variables?.orderId : undefined}
            onReceived={markReceived}
            onOpenOrder={(orderId) => void openOrder(orderId)}
          />
        )}
        {reasons.length > 0 && (
          <RefundsReasons
            reasons={reasons}
            chosen={filters.reason}
            onChoose={(reason) => setFilters({ ...filters, reason })}
          />
        )}
        <section className={styles.card} aria-labelledby="refunds-list">
          <h2 id="refunds-list" className={styles.cardTitle}>
            {t('adminRefunds.list.title')}
          </h2>
          <RefundsFilterBar
            filters={filters}
            onFilters={setFilters}
            moreFilters={moreFilters}
            onMoreFilters={setMoreFilters}
            entries={entries}
            summary={summary}
            reasons={reasons}
          />

          {entries.length === 0 ? (
            <p className={styles.empty}>
              <Icon name="checkc" size="md" />
              {t('adminRefunds.list.none')}
            </p>
          ) : shown.length === 0 ? (
            <p className={styles.muted}>{t('adminRefunds.list.noMatch')}</p>
          ) : (
            <RefundsByDay
              entries={shown}
              late={late}
              onOpenOrder={(orderId) => void openOrder(orderId)}
            />
          )}
        </section>
      </>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>{t('adminRefunds.title')}</h1>
          <p className={styles.muted}>{t('adminRefunds.subtitle')}</p>
        </div>
      </header>

      {(can('refunds.give') || can('orders.cancel')) && (
        <div className={styles.actions}>
          {can('refunds.give') && (
            <button
              type="button"
              className={cx(styles.action, styles.actionMain)}
              onClick={() => setOpen({ kind: 'pick', action: 'refund' })}
            >
              <span className={styles.actionIcon} aria-hidden="true">
                <Icon name="refresh" size="sm" />
              </span>
              <span className={styles.actionText}>
                <strong>{t('adminRefunds.actions.refund')}</strong>
                <span>{t('adminRefunds.actions.refundHint')}</span>
              </span>
            </button>
          )}
          {can('orders.cancel') && (
            <button
              type="button"
              className={styles.action}
              onClick={() => setOpen({ kind: 'pick', action: 'cancel' })}
            >
              <span className={cx(styles.actionIcon, styles.cancelIcon)} aria-hidden="true">
                <Icon name="x" size="sm" />
              </span>
              <span className={styles.actionText}>
                <strong>{t('adminRefunds.actions.cancel')}</strong>
                <span>{t('adminRefunds.actions.cancelHint')}</span>
              </span>
            </button>
          )}
        </div>
      )}

      <div className={styles.rangeRow} role="group" aria-label={t('adminRefunds.ranges.label')}>
        {RANGES.filter((r) => r === 'custom' || within(daysOf(r, today).from)).map((r) => (
          <Chip key={r} pressed={range === r} onClick={() => setRange(r)}>
            {t(`adminRefunds.ranges.${r}`)}
          </Chip>
        ))}
      </div>
      {range === 'custom' && (
        <DateRangeFilter
          id="refunds-days"
          planHistory
          range={custom}
          today={today}
          onChange={setCustom}
        />
      )}
      <p className={styles.countNote}>
        <Icon name="info" size="xs" />
        {t('adminRefunds.countNote')}
      </p>

      {content}

      {open?.kind === 'pick' && (
        <OrderPicker
          kind={open.action}
          today={today}
          onClose={() => setOpen(null)}
          onPick={(order) => setOpen({ kind: open.action, order })}
          {...(open.action === 'cancel' && can('refunds.give')
            ? { onSwitchToRefund: () => setOpen({ kind: 'pick', action: 'refund' }) }
            : {})}
        />
      )}
      {open?.kind === 'refund' && <RefundDialog order={open.order} onClose={() => setOpen(null)} />}
      {open?.kind === 'view' && (
        <OrderDetailDialog order={viewed.data ?? open.order} onClose={() => setOpen(null)} />
      )}
      {openingId && <LoadingSignal />}
      {open?.kind === 'cancel' && (
        <OrderDetailDialog order={open.order} initialView="cancel" onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
