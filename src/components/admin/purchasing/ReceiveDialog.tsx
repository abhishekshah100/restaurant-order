'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useIngredients, useOrdersToReceive, useSuppliers } from '@/api/hooks';
import { useReceive } from '@/api/mutations';
import { Button, Dialog, Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useNow } from '@/hooks/useNow';
import { newEntryId, parseCost } from '@/lib/inventory';
import type { PurchaseOrder } from '@/types/purchasing';
import { useProofPhotos } from '../payments/useProofPhotos';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { BILL_PHOTO, EMPTY_BILL, ReceiveBill, type BillDraft } from './ReceiveBill';
import { ReceiveChecklist } from './ReceiveChecklist';
import { ReceiveDirect } from './ReceiveDirect';
import { ReceiveLineDetails } from './ReceiveLineDetails';
import {
  cameOf,
  counted,
  expiresOf,
  lineInput,
  orderLines,
  problemOf,
  type Line,
} from './receiveLines';
import { ReceivePicker } from './ReceivePicker';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

const ON_THE_WAY = ['approved', 'sent', 'partly_received'];

/**
 * A delivery received, made quick. First, what arrived: one of the orders on the way (late ones
 * first), or something bought without an order. Against an order, its items as a checklist,
 * ticked as ordered (untick what didn't come; "Everything came as ordered" ticks them all again);
 * an item that was different says how many came (more than is still to come is pointed out),
 * how many were refused at the door and why (reason chips), and the price on the bill (how far
 * above the expected one it is, when that's a lot). Without
 * an order: the supplier, then how many of each of their items came, and anything else. Then a
 * photo of the supplier's bill (a big button), with its number and a note under "More". Items
 * that track expiry ask for their last good day (filled from their shelf life). The orders are
 * read afresh, and never said to be none before they're in: a delivery recorded without its order
 * would be counted, and billed, again with it. Sent with an entry id, so a retry records it once.
 */
export function ReceiveDialog({
  orderId: initialOrder,
  onClose,
}: {
  orderId?: string;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, can, clock } = useAdminWorkspace();
  const prices = can(
    'purchase.manage',
    'purchase.approve',
    'purchase.pay',
    'inventory.manage',
    'reports.view',
  );
  const text = usePurchasingText();
  const { showToast } = useToast();
  const receive = useReceive();
  const photos = useProofPhotos(branch.id, 'purchasing');
  const suppliers = useSuppliers(branch.id).data?.suppliers ?? [];
  const ingredients = useIngredients(branch.id).data?.ingredients ?? [];
  const [entryId] = useState(newEntryId);
  // What arrived: an order's id, "direct" (bought without an order), or not chosen yet.
  const [source, setSource] = useState<string | 'direct' | null>(initialOrder ?? null);
  const orderId = source && source !== 'direct' ? source : '';
  const { orders, order: orderRead } = useOrdersToReceive(branch.id, orderId);
  const purchasing = orders.data;
  // Deliveries are bills to pay here: what the bill says in all, and by when.
  const billed = prices && purchasing?.paymentsFrom !== undefined;
  const onTheWay = (purchasing?.orders ?? [])
    .filter((o) => ON_THE_WAY.includes(o.status))
    .sort((a, b) => (a.expectedOn ?? '9999').localeCompare(b.expectedOn ?? '9999'));
  /** The order being received, as read when it was picked. */
  const [order, setOrder] = useState<PurchaseOrder>();
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<Line[] | null>(null);
  const [bill, setBill] = useState<BillDraft>(EMPTY_BILL);
  const [tried, setTried] = useState(false);
  const now = useNow();
  const today = clock.dayKey(now ?? new Date());

  // An order's items, once it's read now (an earlier copy may miss what has come since).
  const read = orderRead.isFetchedAfterMount && !orderRead.isError ? orderRead.data : undefined;
  if (read && read.id === orderId && lines === null) {
    setOrder(read);
    setLines(orderLines(read));
  }
  const shown = lines ?? [];
  const supplierOf = order?.supplier.id ?? supplierId;
  const supplier = suppliers.find((s) => s.id === supplierOf);
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const update = (key: number, change: Partial<Line>) =>
    setLines((all) => (all ?? []).map((l) => (l.key === key ? { ...l, ...change } : l)));
  const expires = (l: Line) => expiresOf(l, byId.get(l.ingredientId), today);
  const problem = (l: Line) => problemOf(l, expires(l), prices);

  const arriving = shown.filter((l) => counted(l) && cameOf(l) > 0);
  const uploading = photos.unsettled([BILL_PHOTO]);
  const billTotalWrong = bill.total.trim() !== '' && parseCost(bill.total) === null;
  const ready =
    Boolean(supplierOf) &&
    arriving.length > 0 &&
    shown.every((l) => problem(l) === null) &&
    !billTotalWrong &&
    !uploading;
  const checkedCount = shown.filter((l) => l.orderLineId && l.check !== 'open').length;

  const submit = () => {
    setTried(true);
    if (!ready) return;
    const proofKey = photos.keysOf(BILL_PHOTO)[0];
    receive.mutate(
      {
        branchId: branch.id,
        body: {
          entryId,
          supplierId: supplierOf,
          ...(orderId ? { orderId } : {}),
          ...(bill.number.trim() ? { invoiceNumber: bill.number.trim() } : {}),
          ...(proofKey ? { proofKey } : {}),
          ...(bill.note.trim() ? { note: bill.note.trim() } : {}),
          ...(billed && bill.total.trim() ? { billTotal: parseCost(bill.total) ?? 0 } : {}),
          ...(billed && bill.dueOn ? { dueOn: bill.dueOn } : {}),
          lines: arriving.map((l) => lineInput(l, expires(l), prices, t)),
        },
      },
      {
        onSuccess: (saved) => {
          showToast(
            t('adminPurchasing.receive.done', { number: text.ref('delivery', saved.number) }),
            {
              tone: 'success',
            },
          );
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'po_closed')
              ? t('adminPurchasing.errors.closed')
              : failedMessage(t, error, t('adminInventory.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };

  /* ---------- What arrived? ---------- */
  if (source === null) {
    return (
      <ReceivePicker
        onTheWay={onTheWay}
        reading={
          // Offline, an earlier copy isn't an answer either.
          orders.isPaused || (orders.isError && !orders.isFetching)
            ? 'failed'
            : orders.isFetching || orders.isPending
              ? 'loading'
              : 'done'
        }
        today={today}
        onClose={onClose}
        onRetry={() => void orders.refetch()}
        onPick={(next) => {
          setOrder(undefined);
          setLines(next === 'direct' ? [] : null);
          setSource(next);
        }}
      />
    );
  }

  /* ---------- Checking it in ---------- */
  const problemShown = (l: Line) => (tried ? problem(l) : null);
  const detailsOf = (l: Line) => (
    <ReceiveLineDetails
      line={l}
      problem={problemShown(l)}
      expires={expires(l)}
      prices={prices}
      priceAlert={purchasing?.priceAlert}
      onChange={(change) => update(l.key, change)}
    />
  );

  const title = order
    ? t('adminPurchasing.receive.titleOrder', { n: order.number })
    : t('adminPurchasing.receive.titleDirect');

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={title}
      className={styles.orderDialog}
      footer={
        <div className={styles.editorFoot}>
          <p className={styles.runningTotal}>
            <span>
              {orderId
                ? t('adminPurchasing.receive.checked', { done: checkedCount, total: shown.length })
                : t.plural('adminPurchasing.orders.lineCount', arriving.length)}
            </span>
            {uploading && <span>{t('adminPurchasing.receive.uploading')}</span>}
          </p>
          <Button
            block
            iconStart="check"
            disabled={uploading || (orderId !== '' && !order)}
            loading={receive.isPending}
            onClick={submit}
          >
            {t('adminPurchasing.receive.confirm')}
          </Button>
        </div>
      }
    >
      <div className={styles.editor}>
        {!initialOrder && (
          <button type="button" className={styles.moreToggle} onClick={() => setSource(null)}>
            <Icon name="back" size="xs" />
            {t('adminPurchasing.receive.changeSource')}
          </button>
        )}
        {!prices && <p className={styles.note}>{t('adminPurchasing.receive.noPrices')}</p>}

        {/* Against an order: its items as a checklist. */}
        {orderId &&
          !order &&
          (orderRead.isPaused || (orderRead.isError && !orderRead.isFetching) ? (
            <div className={styles.readFailed} role="alert">
              <p className={styles.error}>{t('adminPurchasing.receive.orderFailed')}</p>
              <Button
                size="sm"
                variant="secondary"
                iconStart="refresh"
                onClick={() => void orderRead.refetch()}
              >
                {t('adminInventory.retry')}
              </Button>
            </div>
          ) : (
            <p className={styles.muted} role="status" aria-busy="true">
              {t('adminPurchasing.receive.orderLoading')}
            </p>
          ))}
        {order && (
          <ReceiveChecklist
            order={order}
            lines={shown}
            prices={prices}
            nothingChecked={tried && arriving.length === 0}
            // Ticked as ordered, only a last good day is asked.
            detailsOf={(l) =>
              l.check === 'different' || expires(l) !== undefined ? detailsOf(l) : null
            }
            onChange={update}
            onAllCame={() =>
              setLines((all) =>
                (all ?? []).map((l) => ({
                  ...l,
                  check: 'ok',
                  quantity: '',
                  rejected: '',
                  reason: '',
                })),
              )
            }
          />
        )}
        {source === 'direct' && (
          <ReceiveDirect
            suppliers={suppliers}
            supplier={supplier}
            ingredients={ingredients}
            lines={shown}
            prices={prices}
            tried={tried}
            nothingCame={tried && arriving.length === 0}
            problemOf={problemShown}
            detailsOf={detailsOf}
            onSupplier={(id) => {
              setSupplierId(id);
              setLines([]);
            }}
            onLines={(next) => setLines((all) => next(all ?? []))}
          />
        )}
        {(order || supplier) && (
          <ReceiveBill
            bill={bill}
            onBill={(change) => setBill((was) => ({ ...was, ...change }))}
            billed={billed}
            totalWrong={tried && billTotalWrong}
            photos={photos}
          />
        )}
      </div>
    </Dialog>
  );
}
