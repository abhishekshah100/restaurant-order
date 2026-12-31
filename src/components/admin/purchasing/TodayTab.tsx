'use client';

import { useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import {
  useContent,
  useInventoryStock,
  usePayables,
  usePriceChanges,
  usePurchaseOrders,
  useSuppliers,
} from '@/api/hooks';
import { useSavePurchaseOrder } from '@/api/mutations';
import { Button, Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { INVENTORY_READERS } from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { readyOrders } from '@/lib/inventoryPlanning';
import { setupProgress, todayWork } from '@/lib/purchasingToday';
import { suppliersToPay } from '@/lib/supplierPayments';
import type { PurchaseOrder } from '@/types/purchasing';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { BuyingSetup } from './BuyingSetup';
import { PricesToCheckCard } from './PricesToCheckCard';
import { SuppliersToPayCard } from './SuppliersToPayCard';
import { TodayCard } from './TodayCard';
import { useEntryIds } from './useEntryIds';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

export interface TodayActions {
  onOpenOrder: (id: string | 'new') => void;
  onReceive: (orderId?: string) => void;
  onOpenReceipt: (id: string) => void;
  /** Suppliers, to add one or say what they sell. */
  onSuppliers: () => void;
  /** Pay a supplier (Payments). */
  onPay: (supplierId: string) => void;
}

/**
 * Purchasing › Today: where to start and what needs someone now. Until buying is set up, its four
 * steps (ingredients in Inventory, a supplier, what they sell, a first order) with the next one
 * to do. Then, as cards: what's running low by supplier (one tap makes the order, quantities
 * filled in), orders to approve, to send, arriving today, late or sent without a day (to
 * receive), delivered prices to check (a raised one is accepted here, in one tap) and suppliers to
 * pay (late or within a week); each opens where it's dealt with. "All caught up" when nothing
 * waits.
 */
export function TodayTab(actions: TodayActions) {
  const t = useContent('common');
  const { branch, can, clock } = useAdminWorkspace();
  const text = usePurchasingText();
  const { showToast } = useToast();
  const seesStock = can(...INVENTORY_READERS);
  const buys = can('purchase.manage');
  const orders = usePurchaseOrders(branch.id, {}).data;
  const suppliers = useSuppliers(branch.id).data;
  const stock = useInventoryStock(branch.id, seesStock).data;
  const prices = usePriceChanges(branch.id, buys).data;
  const payables = usePayables(branch.id, {}, can('purchase.pay')).data;
  const create = useSavePurchaseOrder();
  const [making, setMaking] = useState<string | null>(null);
  const entries = useEntryIds();
  const today = useTodayKey();

  if (!orders || !suppliers || (seesStock && !stock)) {
    return (
      <p className={styles.muted} aria-busy="true">
        {t('adminInventory.loading')}
      </p>
    );
  }

  const setup = setupProgress({
    ingredients: seesStock ? (stock?.items.length ?? 0) : null,
    suppliers: suppliers.suppliers,
    orders: orders.orders,
  });
  const work = todayWork(orders.orders, prices?.changes ?? [], today);
  const ready = stock && buys ? readyOrders(stock.items, suppliers.suppliers) : null;

  const makeOrder = (supplierId: string) => {
    const order = ready?.orders.find((o) => o.supplier.id === supplierId);
    if (!order) return;
    setMaking(supplierId);
    create.mutate(
      {
        branchId: branch.id,
        body: {
          entryId: entries.of(supplierId),
          supplierId,
          lines: order.lines.map((l) => ({ ingredientId: l.item.ingredientId, quantity: l.packs })),
        },
      },
      {
        onSuccess: (made) => {
          entries.done(supplierId);
          actions.onOpenOrder(made.id);
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminInventory.errors.failed')), { tone: 'error' }),
        onSettled: () => setMaking(null),
      },
    );
  };

  /** When it should come; one to receive says so when no day was set. */
  const due = ({ expectedOn }: PurchaseOrder, receiving: boolean) => {
    if (!expectedOn) return receiving && t('adminPurchasing.today.noDay');
    if (expectedOn === today) return t('adminPurchasing.today.dueToday');
    return t(
      expectedOn < today ? 'adminPurchasing.today.lateSince' : 'adminPurchasing.orders.expected',
      { date: clock.day(expectedOn) },
    );
  };

  const orderRow = (order: PurchaseOrder, action: React.ReactNode, tone?: 'arriving' | 'late') => (
    <li key={order.id} className={cx(styles.row, tone === 'late' && styles.rowLate)}>
      <button
        type="button"
        className={styles.rowMain}
        onClick={() => actions.onOpenOrder(order.id)}
      >
        <span className={styles.rowTitle}>{order.supplier.name}</span>
        <span className={styles.rowMeta}>
          {[
            text.ref('order', order.number),
            t.plural('adminPurchasing.orders.lineCount', order.lines.length),
            order.total !== undefined && text.money(order.total),
            due(order, tone !== undefined),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </button>
      {action}
    </li>
  );

  const cards: React.ReactNode[] = [];
  if (ready && ready.orders.length > 0) {
    cards.push(
      <TodayCard
        key="low"
        icon="alert"
        tone="warn"
        title={t('adminPurchasing.today.low.title')}
        tip={t('adminPurchasing.tips.low')}
        count={ready.orders.reduce((n, o) => n + o.lines.length, 0)}
        hint={t('adminPurchasing.today.low.hint')}
      >
        <ul className={styles.rows}>
          {ready.orders.map((o) => (
            <li key={o.supplier.id} className={styles.row}>
              <span className={styles.rowMain}>
                <span className={styles.rowTitle}>{o.supplier.name}</span>
                <span className={styles.rowMeta}>
                  {[
                    o.lines
                      .slice(0, 3)
                      .map((l) => l.item.name)
                      .join(', ') + (o.lines.length > 3 ? ` +${o.lines.length - 3}` : ''),
                    o.total > 0 && text.money(o.total),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Button
                size="sm"
                iconStart="plus"
                loading={making === o.supplier.id}
                disabled={making !== null && making !== o.supplier.id}
                onClick={() => makeOrder(o.supplier.id)}
              >
                {t('adminPurchasing.today.low.make')}
              </Button>
            </li>
          ))}
        </ul>
        {ready.noSupplier.length > 0 && (
          <p className={styles.note}>
            <Icon name="info" size="xs" />
            {t('adminPurchasing.today.low.noSupplier', {
              names: ready.noSupplier.map((i) => i.name).join(', '),
            })}
          </p>
        )}
      </TodayCard>,
    );
  }
  if (work.arriving.length > 0 && can('purchase.receive', 'purchase.manage')) {
    cards.push(
      <TodayCard
        key="arriving"
        icon="bag"
        tone={work.late > 0 ? 'err' : 'info'}
        title={t('adminPurchasing.today.arriving.title')}
        count={work.arriving.length}
        hint={
          work.late > 0
            ? t.plural('adminPurchasing.today.arriving.late', work.late)
            : t('adminPurchasing.today.arriving.hint')
        }
      >
        <ul className={styles.rows}>
          {work.arriving.map((o) =>
            orderRow(
              o,
              <Button size="sm" iconStart="check" onClick={() => actions.onReceive(o.id)}>
                {t('adminPurchasing.today.arriving.receive')}
              </Button>,
              (o.expectedOn ?? today) < today ? 'late' : 'arriving',
            ),
          )}
        </ul>
      </TodayCard>,
    );
  }
  if (work.toApprove.length > 0 && can('purchase.approve')) {
    cards.push(
      <TodayCard
        key="approve"
        icon="shield"
        tone="warn"
        title={t('adminPurchasing.today.approve.title')}
        count={work.toApprove.length}
        hint={t('adminPurchasing.today.approve.hint')}
      >
        <ul className={styles.rows}>
          {work.toApprove.map((o) =>
            orderRow(
              o,
              <Button size="sm" variant="secondary" onClick={() => actions.onOpenOrder(o.id)}>
                {t('adminPurchasing.today.approve.open')}
              </Button>,
            ),
          )}
        </ul>
      </TodayCard>,
    );
  }
  if (work.toSend.length > 0 && buys) {
    cards.push(
      <TodayCard
        key="send"
        icon="whatsapp"
        tone="info"
        title={t('adminPurchasing.today.send.title')}
        count={work.toSend.length}
        hint={t('adminPurchasing.today.send.hint')}
      >
        <ul className={styles.rows}>
          {work.toSend.map((o) =>
            orderRow(
              o,
              <Button size="sm" variant="secondary" onClick={() => actions.onOpenOrder(o.id)}>
                {t('adminPurchasing.today.send.open')}
              </Button>,
            ),
          )}
        </ul>
      </TodayCard>,
    );
  }
  if (work.pricesToCheck.length > 0 && buys) {
    cards.push(
      <PricesToCheckCard
        key="prices"
        prices={work.pricesToCheck}
        onOpenReceipt={actions.onOpenReceipt}
      />,
    );
  }

  const toPay = suppliersToPay(payables?.suppliers ?? []);
  if (toPay.length > 0) {
    cards.push(
      <SuppliersToPayCard key="pay" suppliers={toPay} today={today} onPay={actions.onPay} />,
    );
  }

  return (
    <div className={styles.today}>
      {/* The usual jobs, always one tap away. */}
      <div className={styles.quick}>
        {buys && (
          <Button iconStart="plus" onClick={() => actions.onOpenOrder('new')}>
            {t('adminPurchasing.orders.new')}
          </Button>
        )}
        {can('purchase.receive', 'purchase.manage') && (
          <Button variant="secondary" iconStart="bag" onClick={() => actions.onReceive()}>
            {t('adminPurchasing.receive.title')}
          </Button>
        )}
        {buys && (
          <Button variant="secondary" iconStart="store" onClick={actions.onSuppliers}>
            {t('adminPurchasing.today.suppliers')}
          </Button>
        )}
      </div>

      {setup.next && <BuyingSetup setup={setup} actions={actions} />}

      {cards.length > 0 ? (
        <div className={styles.cards}>{cards}</div>
      ) : (
        !setup.next && (
          <p className={styles.allGood}>
            <Icon name="checkc" size="sm" />
            <span>
              <strong>{t('adminPurchasing.today.allGood.title')}</strong>
              <span className={styles.muted}>{t('adminPurchasing.today.allGood.hint')}</span>
            </span>
          </p>
        )
      )}
    </div>
  );
}

/** The branch's today ("2026-11-17"). */
function useTodayKey() {
  const { clock } = useAdminWorkspace();
  return clock.dayKey(new Date());
}
