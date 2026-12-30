'use client';

import { useContent } from '@/api/hooks';
import type { CounterSalePayment } from '@/api/contracts';
import { Button, Dialog } from '@/components/ui';
import type { Price } from '@/types/menu';
import type { Order } from '@/types/order';
import { useCollectChoice } from '../payments/CollectFields';
import { CollectScreen } from '../payments/CollectScreen';
import { usePaymentText } from '../payments/usePaymentText';
import screen from '../payments/CollectScreen.module.css';

/**
 * The money for a counter sale, over the order pad: the payment form staff see everywhere, for a
 * sale that isn't saved until it's paid. Closing it leaves the dishes on the pad. It stays open
 * while the sale is being saved, and if that fails.
 */
export function CounterPayment({
  draft,
  giveNow,
  busy,
  onClose,
  onCollect,
}: {
  /** The sale as an order still to pay (lib/counterSale › counterDraft). */
  draft: Order;
  /** Handed over with the payment: nothing goes to the kitchen. */
  giveNow: boolean;
  busy: boolean;
  onClose: () => void;
  /** Paid like this, with this much cash to give back. */
  onCollect: (payment: CounterSalePayment, change: Price) => void;
}) {
  const t = useContent('common');
  const { amount: format } = usePaymentText();
  const orders = [draft];
  const choice = useCollectChoice(orders);

  const submit = () => {
    if (!choice.ready || busy) return;
    // Paid in several ways, or the change kept as a tip: nothing to give back.
    const change = choice.rows || choice.tip > 0 ? 0 : (choice.change ?? 0);
    onCollect(choice.body, change);
  };

  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      presentation="adaptive"
      title={t('adminPayments.collect.titleOrder')}
      description={t(giveNow ? 'adminOrderPad.counter.thenGive' : 'adminOrderPad.counter.thenMake')}
      className={screen.dialog}
      footer={
        <Button block iconStart="check" loading={busy} disabled={!choice.ready} onClick={submit}>
          {t('adminPayments.collect.confirm', { amount: format(choice.toCollect) })}
        </Button>
      }
    >
      <CollectScreen orders={orders} choice={choice} onCollect={submit} unsaved />
    </Dialog>
  );
}
