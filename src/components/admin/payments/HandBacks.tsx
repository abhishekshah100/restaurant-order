'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import type { HandBack } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useRefundReceived } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { WhereBadge } from '../home/WhereBadge';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { RadioTiles } from './PaymentFields';
import { methodIcon, usePaymentText } from './usePaymentText';
import rowStyles from './DueCard.module.css';
import styles from './PaymentDialogs.module.css';

/*
 * Payments › To collect › To hand back (ADR-107): money an order's change gave back to a guest
 * who paid in person (a dish the kitchen couldn't make, a cancellation, a cheaper bill). It's in
 * no drawer until the person who hands it over confirms it here, the way it went.
 */

/** The ways it can go back: cash first, then the branch's other ways to pay in person. */
export function handBackWays(atTable: readonly string[], paidWith?: string) {
  const ways = ['cash', ...atTable.filter((m) => m !== 'cash')];
  return { ways, start: paidWith && ways.includes(paidWith) ? paidWith : 'cash' };
}

/** "#UDY-104 · Asha", or the order alone when it has no name. */
function useOrderLine({ order, name }: HandBack) {
  const t = useContent('common');
  return name ? t('adminPayments.collect.orderLine', { order, name }) : `#${order}`;
}

/** One refund to hand back: where, whose, why and when; the amount; Hand back. */
export function HandBackRow({
  handBack,
  onOpenOrder,
  onHandBack,
}: {
  handBack: HandBack;
  onOpenOrder: (orderId: string) => void;
  onHandBack: () => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const { amount } = usePaymentText();
  const why =
    handBack.reason === 'cancelled'
      ? t('adminPayments.handBack.cancelled')
      : t('adminPayments.handBack.changed');
  const meta = [why, clock.dateTime(handBack.at), handBack.by].filter(Boolean).join(' · ');
  return (
    <li className={rowStyles.row}>
      <button type="button" className={rowStyles.main} onClick={() => onOpenOrder(handBack.order)}>
        <WhereBadge table={handBack.table} mode={handBack.mode} />
        <span className={rowStyles.text}>
          <span className={rowStyles.title}>{useOrderLine(handBack)}</span>
          <span className={rowStyles.meta}>{meta}</span>
        </span>
      </button>
      <span className={rowStyles.amount}>
        <strong className={rowStyles.due}>{amount(handBack.amount)}</strong>
      </span>
      <span className={rowStyles.actions}>
        <Button size="sm" iconStart="refresh" className={rowStyles.collect} onClick={onHandBack}>
          {t('adminPayments.handBack.button')}
        </Button>
      </span>
    </li>
  );
}

/** Confirm handing it over: the way it went (cash comes out of the open drawer). */
export function HandBackDialog({
  handBack,
  onClose,
}: {
  handBack: HandBack | null;
  onClose: () => void;
}) {
  if (!handBack) return null;
  return (
    <HandBackForm key={`${handBack.order}-${handBack.seq}`} handBack={handBack} onClose={onClose} />
  );
}

function HandBackForm({ handBack, onClose }: { handBack: HandBack; onClose: () => void }) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const { amount: format, methodName } = usePaymentText();
  const { showToast } = useToast();
  const received = useRefundReceived();
  const { ways, start } = handBackWays(region.payments.atTable, handBack.paidWith);
  const [way, setWay] = useState(start);
  const amount = format(handBack.amount);
  const line = useOrderLine(handBack);

  const submit = () =>
    received.mutate(
      { branchId: branch.id, orderId: handBack.order, seq: handBack.seq, method: way },
      {
        onSuccess: () => {
          showToast(t('adminPayments.handBack.done', { amount, order: handBack.order }), {
            tone: 'success',
          });
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminCash.errors.closed')
              : failedMessage(t, error, t('adminPayments.failed')),
            { tone: 'error' },
          ),
      },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminPayments.handBack.title', { amount })}
      description={line}
      className={styles.dialog}
      footer={
        <Button block iconStart="refresh" loading={received.isPending} onClick={submit}>
          {t('adminPayments.handBack.confirm', { amount })}
        </Button>
      }
    >
      <div className={styles.form}>
        <section className={styles.block}>
          <RadioTiles<string>
            name="hand-back-way"
            legend={t('adminPayments.refund.way')}
            value={way}
            onChange={setWay}
            columns={3}
            choices={ways.map((w) => ({ id: w, label: methodName(w), icon: methodIcon(w) }))}
          />
        </section>
        <p className={styles.where} role="note">
          {way === 'cash'
            ? t('adminPayments.refund.inPerson', { amount })
            : t('adminPayments.refund.otherWay', { amount, method: methodName(way) })}
        </p>
      </div>
    </Dialog>
  );
}
