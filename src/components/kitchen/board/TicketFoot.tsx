import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { nextKitchenStep } from '@/lib/kitchenBoard';
import type { TicketCardProps } from './TicketCard';
import styles from './TicketCard.module.css';

/** The next step (Start cooking, Mark ready, Hand to rider), a recall, and a message to the waiters. */
export function TicketFoot({
  ticket,
  onStep,
  onDismiss,
  onMessage,
}: Pick<TicketCardProps, 'ticket' | 'onStep' | 'onDismiss' | 'onMessage'>) {
  const t = useContent('kitchen');
  const step = nextKitchenStep(ticket.stage);
  const cancelled = ticket.stage === 'cancelled';
  // Handing to the rider is the whole round's step, not one station's.
  const dispatch = ticket.mode === 'delivery' && ticket.station === undefined;
  return (
    <footer className={styles.foot}>
      {step === 'preparing' && (
        <>
          <Button
            iconStart="flame"
            className={styles.primary}
            onClick={() => onStep(ticket, 'preparing')}
            aria-label={t('ticket.actions.startLabel', { order: ticket.orderId })}
          >
            {t('ticket.actions.start')}
          </Button>
          <Button
            variant="secondary"
            className={styles.skip}
            onClick={() => onStep(ticket, 'ready')}
            aria-label={t('ticket.actions.skipLabel', { order: ticket.orderId })}
          >
            {t('ticket.actions.skip')}
          </Button>
        </>
      )}
      {step === 'ready' && (
        <Button
          iconStart={dispatch ? 'scooter' : 'check'}
          className={cx(styles.primary, styles.readyAction)}
          onClick={() => onStep(ticket, 'ready')}
          aria-label={t('ticket.actions.readyLabel', { order: ticket.orderId })}
        >
          {t(dispatch ? 'ticket.actions.dispatch' : 'ticket.actions.ready')}
        </Button>
      )}
      {ticket.stage === 'ready' && (
        <p className={styles.waiting}>
          <Icon name={ticket.mode === 'takeaway' ? 'bag' : 'cloche'} size="xs" />
          {t(ticket.mode === 'takeaway' ? 'ticket.waiting.takeaway' : 'ticket.waiting.dineIn')}
        </p>
      )}
      {ticket.stage === 'cooking' && ticket.kitchen?.started && (
        <p className={styles.by}>{t('ticket.startedBy', { name: ticket.kitchen.started.by })}</p>
      )}
      {ticket.stage === 'ready' && (
        <Button
          variant="secondary"
          size="sm"
          iconStart="back"
          className={styles.recall}
          onClick={() => onStep(ticket, 'preparing', true)}
          aria-label={t('ticket.actions.recallLabel', { order: ticket.orderId })}
        >
          {t('ticket.actions.recall')}
        </Button>
      )}
      {ticket.stage === 'ready' && ticket.kitchen?.ready && (
        <p className={styles.by}>{t('ticket.markedBy', { name: ticket.kitchen.ready.by })}</p>
      )}
      {!cancelled && onMessage && (
        <button
          type="button"
          className={styles.message}
          onClick={() => onMessage(ticket.key)}
          aria-label={t('ticket.messageLabel', { order: ticket.orderId })}
        >
          <Icon name="msg" size="xs" />
          {t('ticket.message')}
        </button>
      )}
      {cancelled && (
        <>
          <p className={styles.cancelled} role="alert">
            <Icon name="xc" size="sm" />
            {t('ticket.cancelled')}
          </p>
          {onDismiss && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onDismiss(ticket.key)}
              aria-label={t('ticket.dismissLabel', { order: ticket.orderId })}
            >
              {t('ticket.dismiss')}
            </Button>
          )}
        </>
      )}
    </footer>
  );
}
