'use client';

import { useContent } from '@/api/hooks';
import { Icon, type IconName } from '@/components/ui';
import { minutesSince, type QueueItem } from '@/lib/adminService';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { BillActions } from '../requests/BillActions';
import { kitchenText } from '../requests/useRequestText';
import { WhereBadge } from './WhereBadge';
import styles from './QueueItemRow.module.css';

/** From this long, the age turns amber; from twice as long, red. */
const WAIT_WARN_MINUTES = 5;

const KIND_ICONS: Record<QueueItem['kind'], IconName> = {
  waiter: 'bell',
  bill: 'receipt',
  kitchen: 'chef',
  ready: 'cloche',
};

/** Rounds the kitchen hasn't finished: still to start, or cooking. */
const COOKING = new Set(['received', 'preparing']);

/**
 * What the row says: its title, the line under it, and (a ready round of an order with more
 * than one) the rounds still cooking.
 */
function useDescription(item: QueueItem): { title: string; detail?: string; also?: string } {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  if (item.kind === 'waiter') {
    const { reason, note } = item.request;
    return {
      title: t(`adminHome.queue.reasons.${reason}`),
      detail: note ? t('adminHome.queue.note', { note }) : undefined,
    };
  }
  if (item.kind === 'kitchen') return kitchenText(t, item.request);
  if (item.kind === 'bill') {
    const { scope, balance } = item.request;
    return {
      title: t('adminHome.queue.bill.title'),
      detail: [
        t(`adminHome.queue.bill.${scope}`),
        t('adminHome.queue.bill.balance', { amount: money.format(balance) }),
      ].join(' · '),
    };
  }
  const { order, ready } = item;
  // More than one round: say which one is ready, out of how many, and what's still cooking.
  const rounds = order.rounds ?? [];
  const multi = rounds.length > 1 || ready.round > 1;
  const cooking = rounds.filter((r) => COOKING.has(r.status)).map((r) => r.number);
  const items = ready.items ?? [];
  // What to carry, dish by dish (the count when the dishes aren't known).
  const dishes =
    items.length > 0
      ? items.map((i) => `${String(i.quantity)} × ${i.name}`).join(', ')
      : t.plural('adminHome.queue.ready.items', ready.itemCount);
  const total = Math.max(rounds.length, ready.round);
  // One station's part: "Bar ready · Order A105" (the rest of the round still being made).
  const station = ready.station?.name;
  const title =
    station !== undefined
      ? multi
        ? t('adminHome.queue.ready.stationRoundTitle', {
            station,
            round: ready.round,
            total,
            order: order.id,
          })
        : t('adminHome.queue.ready.stationTitle', { station, order: order.id })
      : multi
        ? t('adminHome.queue.ready.roundTitle', { round: ready.round, total, order: order.id })
        : t('adminHome.queue.ready.title', { order: order.id });
  return {
    title,
    detail: [dishes, order.customerName].filter(Boolean).join(' · '),
    ...(multi && cooking.length > 0
      ? {
          also:
            cooking.length === 1
              ? t('adminHome.queue.ready.stillCooking', { round: cooking[0] ?? 0 })
              : t('adminHome.queue.ready.stillCookingMany', { rounds: cooking.join(', ') }),
        }
      : {}),
  };
}

/** One thing waiting on the floor: where, what, how long, and the one action that clears it. */
export function QueueItemRow({
  item,
  now,
  onAct,
}: {
  item: QueueItem;
  now: Date | null;
  onAct: () => void;
}) {
  const t = useContent('common');
  const { title, detail, also } = useDescription(item);
  const { can } = useAdminWorkspace();
  const minutes = now ? minutesSince(item.since, now) : null;
  // A request someone is already on the way to: who.
  const coming = item.kind === 'ready' ? undefined : item.request.acknowledgedBy;
  const table = item.kind === 'ready' ? item.order.table : item.request.table;
  const mode =
    item.kind === 'ready'
      ? item.order.mode
      : item.kind === 'kitchen'
        ? item.request.mode
        : 'dineIn';
  const where =
    table !== undefined
      ? t('adminHome.queue.where.table', { table })
      : t(`adminHome.queue.where.${mode === 'delivery' ? 'delivery' : 'pickup'}`);
  // A round of several says which one it serves.
  const roundOfMany =
    item.kind === 'ready' && ((item.order.rounds?.length ?? 0) > 1 || item.ready.round > 1)
      ? item.ready.round
      : undefined;
  const action =
    item.kind !== 'ready'
      ? t('adminHome.queue.done')
      : mode === 'takeaway'
        ? t('adminHome.queue.handOver')
        : roundOfMany !== undefined
          ? t('adminHome.queue.serveRound', { round: roundOfMany })
          : t('adminHome.queue.serve');

  let age: string | null = null;
  if (minutes !== null) {
    if (minutes < 1) age = t('adminHome.queue.age.now');
    else if (minutes < 60) age = t('adminHome.queue.age.minutes', { count: minutes });
    else
      age = t('adminHome.queue.age.hours', {
        hours: Math.floor(minutes / 60),
        minutes: minutes % 60,
      });
  }

  return (
    <li className={cx(styles.item, styles[item.kind])}>
      <WhereBadge table={table} mode={mode} />
      <div className={styles.body}>
        <p className={styles.title}>
          <Icon name={KIND_ICONS[item.kind]} size="xs" className={styles.kindIcon} />
          {title}
          {item.kind === 'ready' && item.order.token !== undefined && (
            <span className={styles.token}>
              {t('adminOrder.token', { token: item.order.token })}
            </span>
          )}
        </p>
        {detail && <p className={styles.detail}>{detail}</p>}
        {also && (
          <p className={styles.also}>
            <Icon name="flame" size="xs" />
            {also}
          </p>
        )}
        {/* A bill request: print it or collect it here; collected, it's done. */}
        {item.kind === 'bill' && (
          <BillActions
            table={item.request.table}
            scope={item.request.scope}
            onPaid={onAct}
            className={styles.bill}
          />
        )}
      </div>
      {age && (
        <p
          className={cx(
            styles.age,
            minutes !== null && minutes >= WAIT_WARN_MINUTES && styles.waiting,
            minutes !== null && minutes >= WAIT_WARN_MINUTES * 2 && styles.late,
          )}
        >
          <Icon name="clock" size="xs" />
          <time dateTime={item.since}>{age}</time>
          {coming && (
            <span className={styles.who}>
              <Icon name="user" size="xs" />
              {coming}
            </span>
          )}
        </p>
      )}
      {can('service.respond') && (
        <button
          type="button"
          className={cx(styles.action, item.kind === 'ready' && styles.primary)}
          onClick={onAct}
          aria-label={t('adminHome.queue.actionLabel', { action, what: title, where })}
        >
          <Icon name="check" size="xs" className={styles.actionIcon} />
          {action}
        </button>
      )}
    </li>
  );
}
