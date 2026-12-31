import { useContent } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { ticketUrgency } from '@/lib/kitchenBoard';
import type { TicketCardProps } from './TicketCard';
import { TicketTimer } from './TicketTimer';
import styles from './TicketCard.module.css';

/**
 * The top of a ticket: where it goes and the day's token in large type, how long it has waited,
 * then the order and round, the guest and who took it.
 */
export function TicketHead({
  ticket,
  where,
  urgency,
  fresh,
  changed,
  waiting,
  onOpen,
  numbers,
  showStage,
}: Pick<TicketCardProps, 'ticket' | 'waiting' | 'onOpen' | 'numbers'> & {
  where: string;
  urgency: ReturnType<typeof ticketUrgency>;
  /** Placed a moment ago. */
  fresh: boolean;
  /** Changed by the guest or a waiter in the last few minutes. */
  changed: boolean;
  showStage: boolean;
}) {
  const t = useContent('kitchen');
  const { clock } = useAdminWorkspace();
  const cookStage = ticket.stage === 'new' || ticket.stage === 'cooking' ? ticket.stage : null;
  const cancelled = ticket.stage === 'cancelled';
  return (
    <>
      <header className={styles.head}>
        <div className={styles.where}>
          {onOpen ? (
            <button
              type="button"
              className={cx(styles.place, styles.placeButton)}
              onClick={() => onOpen(ticket.key)}
              aria-label={t('ticket.open', { where })}
            >
              {ticket.table === undefined && (
                <Icon name={ticket.mode === 'delivery' ? 'scooter' : 'bag'} size="sm" />
              )}
              {where}
              <Icon name="expand" size="xs" className={styles.openIcon} />
            </button>
          ) : (
            <span className={styles.place}>
              {ticket.table === undefined && (
                <Icon name={ticket.mode === 'delivery' ? 'scooter' : 'bag'} size="sm" />
              )}
              {where}
            </span>
          )}
          {showStage && cookStage && (
            <span className={styles.stage}>
              <Icon name={cookStage === 'new' ? 'bell' : 'flame'} size="xs" />
              {t(`board.lanes.${cookStage}`)}
            </span>
          )}
          {ticket.rush && !cancelled && (
            <span className={styles.rush}>
              <Icon name="flame" size="xs" />
              {t('ticket.rush')}
            </span>
          )}
          {ticket.phoneUnconfirmed && !cancelled && (
            <span className={styles.numbers}>{t('ticket.phoneUnconfirmed')}</span>
          )}
          {/* The day's token: what the pass calls out. */}
          {ticket.token !== undefined && (
            <span className={styles.token}>{t('ticket.token', { token: ticket.token })}</span>
          )}
          {/* The station's ticket number (KOT 23, BOT 11), what the slip says. */}
          {numbers && <span className={styles.numbers}>{numbers}</span>}
        </div>
        {!cancelled && (
          <div className={styles.clock}>
            <span className={styles.timer}>
              <span className={styles.dot} aria-hidden="true" />
              <TicketTimer
                since={
                  ticket.stage === 'ready' ? (ticket.readyAt ?? ticket.placedAt) : ticket.placedAt
                }
                label={(time) =>
                  t(ticket.stage === 'ready' ? 'ticket.timer.ready' : 'ticket.timer.open', { time })
                }
              />
            </span>
            <span className={styles.urgency}>{t(`ticket.urgency.${urgency}`)}</span>
          </div>
        )}
      </header>

      <div className={styles.title}>
        <h3 className={styles.order}>
          {t('ticket.order', { order: ticket.orderId })}
          {fresh && !showStage && <span className={styles.fresh}>{t('ticket.fresh')}</span>}
          {changed && ticket.changedAt && (
            <span className={styles.changed}>
              {t('ticket.changed', { time: clock.time(ticket.changedAt) })}
            </span>
          )}
          {ticket.roundCount > 1 && (
            <span className={styles.round}>
              {t('ticket.round', { round: ticket.round, count: ticket.roundCount })}
            </span>
          )}
          {waiting && (
            <span className={styles.unsent} role="status">
              <Icon name="wifioff" size="xs" />
              {t('outbox.waiting')}
            </span>
          )}
        </h3>
        <p className={styles.meta}>
          <span>{ticket.customerName}</span>
          <span className={styles.source} data-source={ticket.source}>
            <Icon name={ticket.source === 'guest' ? 'mobile' : 'user'} size="xs" />
            {ticket.takenBy ?? t(`ticket.source.${ticket.source}`)}
          </span>
        </p>
      </div>
    </>
  );
}
