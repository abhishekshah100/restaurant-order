'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useEditOrderDetails } from '@/api/mutations';
import { Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useMinute } from '@/hooks/useOffers';
import { dueOn } from '@/lib/adminOrders';
import { deliveryAreas, pickupOptions } from '@/lib/fulfilment';
import {
  detailsChanges,
  hasErrors,
  phoneDraftErrors,
  phoneDraftOf,
  pickupToSend,
  type PhoneMode,
} from '@/lib/orderPad';
import type { Order } from '@/types/order';
import { PhoneDetails } from '../orderPad/PhoneDetails';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './OrderDetailDialog.module.css';

/**
 * A phone order's details changed, in the order's pop-up: the caller's name and number, the
 * pickup time (takeaway) or the address (delivery), filled in as they are, checked as when the
 * order was taken. Save sends only what changed; nothing changed, nothing sent.
 */
export function EditOrderDetails({ order, onDone }: { order: Order; onDone: () => void }) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useEditOrderDetails();
  const mode: PhoneMode = order.mode === 'delivery' ? 'delivery' : 'takeaway';
  const [before] = useState(() => phoneDraftOf(order));
  const [draft, setDraft] = useState(before);
  const [tried, setTried] = useState(false);
  const minute = useMinute();
  // A new pickup time as it will be sent; the one it has stays as it is.
  const pickupAt =
    mode === 'takeaway' && draft.pickupAt !== before.pickupAt && minute !== null
      ? pickupToSend(draft.pickupAt, pickupOptions(region, new Date(minute)))
      : draft.pickupAt;
  const errors = phoneDraftErrors(
    draft,
    mode,
    region.mobile,
    deliveryAreas(region.modes.delivery.zones),
    pickupAt,
  );
  const changes = detailsChanges(before, draft, mode, pickupAt);
  const changed = Object.keys(changes).length > 0;

  const submit = () => {
    setTried(true);
    if (hasErrors(errors) || !changed) return;
    save.mutate(
      { branchId: branch.id, orderId: order.id, body: changes },
      {
        onSuccess: () => {
          showToast(t('adminOrder.details.saved', { order: order.id }), { tone: 'success' });
          onDone();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'pickup_unavailable')
              ? t('adminOrder.details.pickupGone')
              : isApiError(error, 'area_not_served')
                ? t('adminOrder.details.areaNotServed')
                : isApiError(error, 'order_closed')
                  ? t('adminOrder.details.closed')
                  : failedMessage(t, error, t('adminOrder.failed')),
            { tone: 'error' },
          ),
      },
    );
  };

  return (
    <div className={styles.editDetails}>
      <p className={styles.editDetailsHint}>{t('adminOrder.details.hint')}</p>
      {/* Paid: its bill and invoice never go up, so a dearer area's fee isn't charged (H3). */}
      {mode === 'delivery' && dueOn(order) <= 0 && (
        <p className={styles.editDetailsHint}>{t('adminOrder.details.paidFee')}</p>
      )}
      <PhoneDetails
        mode={mode}
        value={draft}
        onChange={setDraft}
        errors={tried ? errors : {}}
        canCollect={false}
        withPayment={false}
      />
      <Button block iconStart="check" disabled={!changed} loading={save.isPending} onClick={submit}>
        {t('adminOrder.details.save')}
      </Button>
    </div>
  );
}
