'use client';

import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useAcceptPrice } from '@/api/mutations';
import { Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { DOUBLE_TAP_MS } from '@/lib/constants';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePurchasingText } from './usePurchasingText';

/**
 * When the server last answered, for any of them. The next item has then just moved up under the
 * finger, or this one has another price: the second tap of a double tap would accept it unread.
 */
let answeredAt = 0;

/**
 * Beside a delivered price far above the expected one: it's right, so nobody is asked again. One
 * tap, and the message has Undo. Accepted is the price on the screen: when someone has just
 * corrected it, that's said and the new one is read.
 */
export function AcceptPriceButton({
  receiptId,
  lineId,
  name,
  price,
}: {
  receiptId: string;
  lineId: string;
  /** The item, for the messages. */
  name: string;
  price: number;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const text = usePurchasingText();
  const { showToast } = useToast();
  const accept = useAcceptPrice();

  const send = (accepted: boolean) =>
    // The row is gone once it's accepted: the promise still answers, for the message.
    void accept
      .mutateAsync({ branchId: branch.id, id: receiptId, body: { lineId, price, accepted } })
      .then(
        () =>
          accepted
            ? showToast(
                t('adminPurchasing.receipts.acceptDone', { item: name, price: text.money(price) }),
                {
                  tone: 'success',
                  actionLabel: t('adminPurchasing.receipts.acceptUndo'),
                  onAction: () => send(false),
                },
              )
            : showToast(t('adminPurchasing.receipts.acceptUndone', { item: name })),
        (error: unknown) =>
          showToast(
            isApiError(error, 'price_changed')
              ? t('adminPurchasing.errors.priceChanged')
              : failedMessage(t, error, t('adminInventory.errors.failed')),
            { tone: 'error' },
          ),
      )
      .finally(() => {
        answeredAt = Date.now();
      });

  return (
    <Button
      size="sm"
      variant="secondary"
      aria-label={t('adminPurchasing.receipts.acceptOf', { item: name })}
      loading={accept.isPending}
      onClick={() => {
        if (Date.now() - answeredAt >= DOUBLE_TAP_MS) send(true);
      }}
    >
      {t('adminPurchasing.receipts.accept')}
    </Button>
  );
}
