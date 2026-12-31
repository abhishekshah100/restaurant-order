import { useContent } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { Icon } from '@/components/ui';
import {
  isScheduled,
  minutesLeft,
  PASS_STATION,
  stationProgress,
  ticketStartBy,
} from '@/lib/kitchenBoard';
import { allergensIn, stockIssue } from '@/lib/kitchenItems';
import type { TicketCardProps } from './TicketCard';
import styles from './TicketCard.module.css';

/**
 * What to know before cooking: when it's due, an allergy (above everything else), the kitchen
 * note, dishes that went off the menu, and at the pass each station's progress.
 */
export function TicketNotices({
  ticket,
  now,
  station,
  categoryOf,
  dishOf,
  stationNameOf,
  allDone,
}: Pick<
  TicketCardProps,
  'ticket' | 'now' | 'station' | 'categoryOf' | 'dishOf' | 'stationNameOf'
> & {
  /** Every dish is done: ready for the pass. */
  allDone: boolean;
}) {
  const t = useContent('kitchen');
  const { clock, region } = useAdminWorkspace();
  const toCook = ticket.stage === 'new' || ticket.stage === 'cooking';
  const cancelled = ticket.stage === 'cancelled';
  const scheduled = now ? isScheduled(ticket, now, region) : false;
  const progress = station === PASS_STATION && toCook ? stationProgress(ticket, categoryOf) : [];
  // Items still to cook that can't be made now: the waiter has to tell the guest.
  const offMenu = toCook
    ? ticket.items.filter((item) => stockIssue(item, dishOf(item.dishSlug))).length
    : 0;
  // An allergy named in a note, or tagged on the table by the waiter: flagged above everything.
  const allergy = allergensIn([
    ticket.kitchenNote,
    ...ticket.items.map((item) => item.note),
    ticket.allergy?.text,
  ]);
  const allergyFlagged = allergy.flagged || ticket.allergy !== undefined;

  // When it's due, and how it's doing, for new and cooking tickets.
  let due: string | null = null;
  if (ticket.stage !== 'ready' && now) {
    const left = minutesLeft(ticket, now);
    const status =
      left < 0
        ? t('ticket.late', { count: -left })
        : t('ticket.dueIn', { count: Math.max(0, left) });
    due = `${t('ticket.due', { time: clock.time(ticket.dueAt) })} · ${status}`;
  }
  const place =
    ticket.mode === 'takeaway' && ticket.pickupAt
      ? ticket.asap
        ? t('ticket.asap')
        : t('ticket.pickupAt', { time: clock.dateTime(ticket.pickupAt) })
      : ticket.mode === 'delivery' && ticket.deliveryArea
        ? t('ticket.deliveryTo', { area: ticket.deliveryArea })
        : null;

  return (
    <>
      {!cancelled && (due || place || scheduled) && (
        <p className={styles.due}>
          <Icon name={ticket.mode === 'delivery' ? 'scooter' : 'clock'} size="xs" />
          {[
            scheduled
              ? t('ticket.scheduled', { time: clock.time(ticketStartBy(ticket, region)) })
              : due,
            place,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}

      {allergyFlagged && (
        <p className={styles.allergy} role="note">
          <Icon name="alert" size="sm" />
          {allergy.allergens.length > 0
            ? t('ticket.allergyWith', { list: allergy.allergens.join(', ') })
            : t('ticket.allergy')}
          {ticket.allergy?.text && allergy.allergens.length === 0
            ? ` · ${t('ticket.tableNote', { note: ticket.allergy.text })}`
            : null}
        </p>
      )}

      {ticket.kitchenNote && (
        <p className={styles.note}>
          <Icon name="msg" size="xs" />
          <span>
            <span className="visually-hidden">{t('ticket.kitchenNote')}</span>
            {ticket.kitchenNote}
          </span>
        </p>
      )}

      {offMenu > 0 && (
        <p className={styles.stockWarning} role="note">
          <Icon name="alert" size="xs" />
          {t.plural('ticket.stock.warning', offMenu)}
        </p>
      )}

      {progress.length > 1 && (
        <ul className={styles.progress} aria-label={t('pass.progress')}>
          {progress.map((p) => (
            <li
              key={p.station ?? 'other'}
              className={styles.stationChip}
              data-done={p.done === p.total || undefined}
            >
              {p.done === p.total && <Icon name="check" size="xs" />}
              <span>{stationNameOf?.(p.station) ?? t('pass.other')}</span>
              <span className={styles.stationCount}>
                {t('pass.count', { done: p.done, total: p.total })}
              </span>
            </li>
          ))}
        </ul>
      )}

      {allDone && (
        <p className={styles.allDone} role="status">
          <Icon name="check" size="xs" />
          {t('pass.allDone')}
        </p>
      )}
    </>
  );
}
