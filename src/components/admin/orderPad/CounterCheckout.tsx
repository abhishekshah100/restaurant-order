'use client';

import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { isApiError } from '@/api/client';
import type { CounterSalePayment } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import type { useTakeCounterSale } from '@/api/mutations';
import { refreshAfter } from '@/api/refreshAfter';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Chip } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { dueOn } from '@/lib/adminOrders';
import {
  counterDraft,
  counterRequest,
  type CounterBill,
  type CounterResult,
} from '@/lib/counterSale';
import type { MenuCatalog } from '@/lib/menu';
import { padTotals, type PadLines } from '@/lib/orderPad';
import type { Price } from '@/types/menu';
import type { Order } from '@/types/order';
import { usePaymentPrint } from '../payments/PaymentPrint';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './CounterSale.module.css';
import padStyles from './OrderPad.module.css';

// Fetched as the pad opens (below), so the payment is there by the time it's asked for.
const loadPayment = () => import('./CounterPayment').then((m) => m.CounterPayment);
const CounterPayment = dynamic(loadPayment, { ssr: false, loading: () => <LoadingSignal /> });
const CollectDialog = dynamic(
  () => import('../payments/CollectDialog').then((m) => m.CollectDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/**
 * The order pad's footer for a counter sale: who makes it (the kitchen, or handed over at once),
 * then Review order or Save unpaid, and Take payment. The payment opens over the pad and the sale
 * is saved with it (POST …/orders/counter), so nothing reaches the kitchen unpaid; closing it
 * leaves the dishes. Saved unpaid (a discount, a business bill, someone who pays later), the usual
 * payment opens for the order. A sale that costs nothing is saved without one.
 */
export function CounterCheckout({
  step,
  menu,
  lines,
  sale,
  kitchenNote,
  idempotencyKey,
  give,
  printHere,
  sell,
  onReview,
  onDone,
  onUnavailable,
}: {
  step: 'menu' | 'review';
  menu: MenuCatalog;
  /** The pad's lines, as picked. */
  lines: PadLines;
  /** What they come to now. */
  sale: Pick<CounterBill, 'customerName' | 'lines' | 'bill' | 'at'>;
  kitchenNote: string;
  /** This sale's key: sent again after a lost answer, it's sold once. */
  idempotencyKey: string;
  /** Given at once instead of made by the kitchen; missing for staff who can't hand over. */
  give?: { on: boolean; onChange: (on: boolean) => void } | undefined;
  printHere: boolean;
  /** The pad's: it stays open while a sale is being saved. */
  sell: ReturnType<typeof useTakeCounterSale>;
  onReview: () => void;
  /** The sale is saved: the pad says so and clears for the next customer. */
  onDone: (result: CounterResult) => void;
  /** Dishes that can't be sold now: the pad names them. */
  onUnavailable: (error: unknown) => void;
}) {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { amount: format, waiveLimit } = usePaymentText();
  const { showToast } = useToast();
  const client = useQueryClient();
  const print = usePaymentPrint();
  // The lines the payment was opened for: a dish taken off the menu meanwhile closes it.
  const [payingFor, setPayingFor] = useState<PadLines | null>(null);
  const paying = payingFor === lines;
  /** Saved unpaid: its payment, as for any order. */
  const [collecting, setCollecting] = useState<Order | null>(null);
  // What the server said it comes to, while the pad still works out the total it refused.
  const [corrected, setCorrected] = useState<{ lines: PadLines; from: Price; to: Price } | null>(
    null,
  );
  useEffect(() => {
    // Not there (offline): asked for again when the payment opens.
    loadPayment().catch(() => undefined);
  }, []);

  const total =
    corrected && corrected.lines === lines && corrected.from === sale.bill.total
      ? corrected.to
      : sale.bill.total;
  const { items } = padTotals(lines);
  const busy = sell.isPending;
  const giveNow = give?.on === true;

  const save = (payment?: CounterSalePayment, change: Price = 0) => {
    if (busy) return;
    const body = counterRequest(lines, {
      customerName: sale.customerName,
      kitchenNote,
      idempotencyKey,
      payment,
      // Not before it's paid.
      giveNow: giveNow && (payment !== undefined || total === 0),
      printHere,
    });
    sell.mutate(
      { branchId: branch.id, body },
      {
        onSuccess: (order) => {
          onDone({ kind: 'sold', order, change });
          // Still to pay: saved unpaid, now or by an earlier try whose answer never came.
          if (dueOn(order) > 0) setCollecting(order);
        },
        onError: failed,
      },
    );
  };

  const failed = (error: unknown) => {
    if (isApiError(error, 'item_unavailable')) {
      setPayingFor(null);
      onUnavailable(error);
      return;
    }
    if (isApiError(error, 'entry_changed')) {
      const { order = '', token, amount: taken = 0 } = error.body ?? {};
      onDone({ kind: 'already', order, taken, ...(token !== undefined ? { token } : {}) });
      return;
    }
    let message = failedMessage(t, error, t('adminPayments.failed'));
    if (isApiError(error, 'register_closed')) message = t('adminCash.errors.closed');
    if (isApiError(error, 'waive_limit')) message = waiveLimit(error.body);
    if (isApiError(error, 'bill_changed')) {
      // A price or an offer changed: they're read again, and this is the amount until they're in.
      const due = error.body?.due ?? 0;
      setCorrected({ lines, from: sale.bill.total, to: due });
      void refreshAfter(client, 'offersChanged', branch.id);
      if (due === 0) setPayingFor(null);
      message = t('adminPayments.collect.billChanged', { amount: format(due) });
    }
    showToast(message, { tone: 'error' });
  };

  return (
    <div className={styles.checkout}>
      {give && (
        <div className={styles.makes} role="group" aria-label={t('adminOrderPad.counter.makes')}>
          <Chip pressed={!giveNow} onClick={() => give.onChange(false)}>
            {t('adminOrderPad.counter.kitchen')}
          </Chip>
          <Chip pressed={giveNow} onClick={() => give.onChange(true)}>
            {t('adminOrderPad.counter.now')}
          </Chip>
        </div>
      )}
      <div className={padStyles.footerRow}>
        {step === 'menu' ? (
          <Button
            block
            variant="secondary"
            disabled={items === 0}
            meta={items > 0 ? t.plural('adminOrderPad.items', items) : undefined}
            onClick={onReview}
          >
            {t('adminOrderPad.review')}
          </Button>
        ) : (
          total > 0 && (
            <Button
              block
              variant="secondary"
              loading={busy && !paying}
              disabled={items === 0 || busy}
              onClick={() => save()}
            >
              {t('adminOrderPad.counter.later')}
            </Button>
          )
        )}
        {items === 0 || total > 0 ? (
          <Button
            block
            iconStart="cash"
            disabled={items === 0 || busy}
            meta={items > 0 ? money.format(total) : undefined}
            onClick={() => setPayingFor(lines)}
          >
            {t('adminOrderPad.counter.pay')}
          </Button>
        ) : (
          <Button block iconStart="check" loading={busy} onClick={() => save()}>
            {t('adminOrderPad.counter.free')}
          </Button>
        )}
      </div>
      {paying && (
        <CounterPayment
          draft={counterDraft(
            { ...sale, branchId: branch.id, total },
            menu,
            region.currency.minorUnit,
          )}
          giveNow={giveNow}
          busy={busy}
          onClose={() => setPayingFor(null)}
          onCollect={save}
        />
      )}
      {collecting && (
        <CollectDialog
          target={{ kind: 'order', order: collecting }}
          onClose={() => setCollecting(null)}
          onPrint={(target) => print.bill(target.kind === 'order' ? [target.order] : target.orders)}
        />
      )}
      {print.sheet}
    </div>
  );
}
