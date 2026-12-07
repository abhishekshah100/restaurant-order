'use client';

import { useState } from 'react';
import { useContent, useSuppliers } from '@/api/hooks';
import { Button, Icon, SearchField } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { Supplier } from '@/types/purchasing';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './Purchasing.module.css';
import { SupplierDialog, type Pane } from './SupplierDialog';

/**
 * Purchasing › Suppliers: each supplier as a card (name, who to ask for, phone with Call and
 * WhatsApp, how many items they sell, open orders) with Order from them; search by name. A card
 * opens the supplier; New supplier adds one.
 */
export function SuppliersTab({ onNewOrder }: { onNewOrder: (supplierId: string) => void }) {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const query = useSuppliers(branch.id);
  const [open, setOpen] = useState<{ id: string | 'new'; pane?: Pane; saved?: Supplier } | null>(
    null,
  );
  const [search, setSearch] = useState('');
  if (!query.data) {
    return (
      <p className={styles.muted} aria-busy={!query.isError}>
        {query.isError ? t('adminInventory.failed') : t('adminInventory.loading')}
      </p>
    );
  }
  const { suppliers } = query.data;
  const q = search.trim().toLowerCase();
  const shown = suppliers.filter(
    (s) =>
      !q || s.name.toLowerCase().includes(q) || (s.contactName ?? '').toLowerCase().includes(q),
  );
  // Just saved: the list may not have it yet.
  const current =
    open && open.id !== 'new' ? (suppliers.find((s) => s.id === open.id) ?? open.saved) : undefined;

  return (
    <div className={styles.today}>
      <div className={styles.toolbar}>
        {can('purchase.manage') && (
          <Button iconStart="plus" onClick={() => setOpen({ id: 'new' })}>
            {t('adminPurchasing.suppliers.new')}
          </Button>
        )}
        {suppliers.length > 4 && (
          <SearchField
            value={search}
            onChange={setSearch}
            label={t('adminPurchasing.suppliers.search')}
            placeholder={t('adminPurchasing.suppliers.search')}
            className={styles.search}
          />
        )}
      </div>
      {suppliers.length === 0 ? (
        <div className={styles.empty}>
          <Icon name="store" size="md" />
          <p>{t('adminPurchasing.suppliers.empty')}</p>
        </div>
      ) : (
        <ul className={styles.orderCards}>
          {shown.map((s) => {
            const phone = s.phone?.replace(/[^\d+]/g, '');
            const wa = s.phone?.replace(/\D/g, '');
            return (
              <li key={s.id}>
                <article className={styles.orderCard}>
                  <button
                    type="button"
                    className={styles.orderOpen}
                    onClick={() => setOpen({ id: s.id })}
                  >
                    <span className={styles.orderTop}>
                      <span className={styles.orderSupplier}>{s.name}</span>
                      {s.openOrders > 0 && (
                        <span className={styles.badge} data-tone="info">
                          {t.plural('adminPurchasing.suppliers.openOrders', s.openOrders)}
                        </span>
                      )}
                    </span>
                    <span className={styles.orderMeta}>
                      {[s.contactName, s.phone].filter(Boolean).join(' · ') ||
                        t('adminPurchasing.suppliers.noPhone')}
                    </span>
                    <span
                      className={cx(styles.orderDue, s.items.length === 0 && styles.orderDueLate)}
                    >
                      <Icon name="list" size="xs" />
                      {s.items.length > 0
                        ? t.plural('adminPurchasing.suppliers.itemCount', s.items.length)
                        : t('adminPurchasing.suppliers.noItemsYet')}
                    </span>
                  </button>
                  <div className={styles.orderFoot}>
                    <span className={styles.contactButtons}>
                      {phone && (
                        <Button
                          size="sm"
                          variant="secondary"
                          iconStart="phone"
                          href={`tel:${phone}`}
                        >
                          {t('adminPurchasing.suppliers.call')}
                        </Button>
                      )}
                      {wa && (
                        <Button
                          size="sm"
                          variant="secondary"
                          iconStart="whatsapp"
                          onClick={() => window.open(`https://wa.me/${wa}`, '_blank', 'noopener')}
                        >
                          {t('adminPurchasing.suppliers.whatsApp')}
                        </Button>
                      )}
                    </span>
                    {can('purchase.manage') &&
                      (s.items.length > 0 ? (
                        <Button size="sm" iconStart="plus" onClick={() => onNewOrder(s.id)}>
                          {t('adminPurchasing.suppliers.order')}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          iconStart="plus"
                          onClick={() => setOpen({ id: s.id, pane: 'items' })}
                        >
                          {t('adminPurchasing.suppliers.addItems')}
                        </Button>
                      ))}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
      {open && (
        <SupplierDialog
          key={open.id}
          supplier={current}
          {...(open.pane ? { pane: open.pane } : {})}
          onSaved={(saved) => setOpen({ id: saved.id, pane: 'items', saved })}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
