'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useIngredients } from '@/api/hooks';
import { useSetSupplierItems } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { supplierItemInput } from '@/lib/purchasingFlow';
import type { Supplier } from '@/types/purchasing';
import { draftKey } from '../inventory/draftKey';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CopySupplierDialog, useCopyTargets } from './CopySupplierDialog';
import { SupplierDetails } from './SupplierDetails';
import { SupplierItemPicker } from './SupplierItemPicker';
import { priceBad, SupplierItems, type ItemDraft } from './SupplierItems';
import { useSupplierDetails } from './useSupplierDetails';
import styles from './Purchasing.module.css';

export type Pane = 'details' | 'items';

/**
 * A supplier, in two parts: Details (name and phone first; the rest under "More details") and
 * What they sell (searchable; each item's pack, price and whether they're the one to buy it
 * from; "Add from my ingredients" ticks several at once). A new supplier starts with Details and
 * goes on to What they sell once saved. Archive at the bottom of Details.
 */
export function SupplierDialog({
  supplier,
  pane: startPane,
  quick = false,
  onSaved,
  onClose,
}: {
  supplier?: Supplier;
  pane?: Pane;
  /** Opened from a picker: a new one is saved and handed back, without What they sell. */
  quick?: boolean;
  /** A new supplier saved: shown again, at What they sell (or, quick, picked). */
  onSaved: (saved: Supplier) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const manage = can('purchase.manage');
  const { showToast } = useToast();
  const setItems = useSetSupplierItems();
  const ingredients = useIngredients(branch.id).data?.ingredients ?? [];
  const [pane, setPane] = useState<Pane>(supplier ? (startPane ?? 'details') : 'details');
  // Add to other branches (Inventory Advanced), in its own dialog in place of this one.
  const [copying, setCopying] = useState(false);
  const copyTargets = useCopyTargets().length;
  const [items, setItemDrafts] = useState<ItemDraft[]>(
    () =>
      supplier?.items.map((i) => ({
        key: draftKey(),
        ingredientId: i.ingredientId,
        measure: '',
        price: i.price !== undefined ? String(i.price) : '',
        code: i.supplierCode ?? '',
        preferred: i.preferred,
      })) ?? [],
  );
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pickSearch, setPickSearch] = useState('');
  const [tried, setTried] = useState(false);

  const failed = (error: unknown, marked = false) =>
    showToast(
      isApiError(error, 'name_taken')
        ? t('adminInventory.errors.nameTaken')
        : isApiError(error, 'supplier_in_use')
          ? t('adminPurchasing.errors.supplierInUse')
          : isApiError(error, 'supplier_item_gone')
            ? t('adminPurchasing.errors.supplierItemGone', {
                name: error.body?.ingredients?.[0] ?? '',
              })
            : failedMessage(t, error, t('adminInventory.errors.failed'), marked),
      { tone: 'error' },
    );
  const details = useSupplierDetails({ supplier, quick, onFailed: failed, onSaved, onClose });
  const itemsOk = items.every((i) => i.ingredientId && !priceBad(i));
  const listed = new Set(items.map((i) => i.ingredientId));

  const saveItems = () => {
    setTried(true);
    if (!supplier || !itemsOk) return;
    setItems.mutate(
      {
        branchId: branch.id,
        id: supplier.id,
        items: items.map((i) =>
          supplierItemInput(
            i,
            supplier.items.find((c) => c.ingredientId === i.ingredientId),
          ),
        ),
      },
      {
        // Done: back to the list, where their card has Order from them.
        onSuccess: () => {
          showToast(
            items.length > 0
              ? t.plural('adminPurchasing.suppliers.itemsSaved', items.length, {
                  name: supplier.name,
                })
              : t('adminPurchasing.suppliers.saved', { name: supplier.name }),
            { tone: 'success' },
          );
          onClose();
        },
        onError: (error) => failed(error),
      },
    );
  };

  const footer = !manage ? undefined : pane === 'details' ? (
    <Button
      block
      iconStart="check"
      disabled={!details.form.name.trim()}
      loading={details.saving}
      onClick={details.saveDetails}
    >
      {supplier
        ? t('adminPurchasing.suppliers.save')
        : quick
          ? t('adminPurchasing.suppliers.add')
          : t('adminPurchasing.suppliers.addNext')}
    </Button>
  ) : adding ? (
    <div className={styles.footButtons}>
      <Button variant="secondary" onClick={() => setAdding(false)}>
        {t('adminPurchasing.returns.cancel')}
      </Button>
      <Button
        iconStart="plus"
        disabled={picked.size === 0}
        onClick={() => {
          setItemDrafts((all) => [
            ...all,
            ...[...picked].map((ingredientId) => ({
              key: draftKey(),
              ingredientId,
              measure: '',
              price: '',
              code: '',
              preferred: true,
            })),
          ]);
          setPicked(new Set());
          setAdding(false);
        }}
      >
        {t.plural('adminPurchasing.suppliers.addPicked', picked.size)}
      </Button>
    </div>
  ) : (
    <Button block iconStart="check" loading={setItems.isPending} onClick={saveItems}>
      {t('adminPurchasing.suppliers.saveItems')}
    </Button>
  );

  if (copying && supplier) {
    return <CopySupplierDialog supplier={supplier} onClose={() => setCopying(false)} />;
  }

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      className={styles.orderDialog}
      title={supplier ? supplier.name : t('adminPurchasing.suppliers.newTitle')}
      {...(footer ? { footer } : {})}
    >
      <div className={styles.editor}>
        {supplier && (
          <div
            className={styles.panes}
            role="tablist"
            aria-label={t('adminPurchasing.suppliers.panes')}
          >
            {(['details', 'items'] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={pane === p}
                className={styles.paneTab}
                onClick={() => setPane(p)}
              >
                {t(`adminPurchasing.suppliers.pane.${p}`)}
                {p === 'items' && <span className={styles.viewCount}>{items.length}</span>}
              </button>
            ))}
          </div>
        )}

        {pane === 'details' && (
          <SupplierDetails
            supplier={supplier}
            manage={manage}
            details={details}
            canCopy={copyTargets > 0}
            onCopy={() => setCopying(true)}
          />
        )}

        {pane === 'items' && supplier && adding && (
          <SupplierItemPicker
            ingredients={ingredients}
            listed={listed}
            search={pickSearch}
            onSearch={setPickSearch}
            picked={picked}
            onPicked={setPicked}
          />
        )}

        {pane === 'items' && supplier && !adding && (
          <SupplierItems
            supplier={supplier}
            manage={manage}
            ingredients={ingredients}
            items={items}
            onItems={setItemDrafts}
            search={search}
            onSearch={setSearch}
            tried={tried}
            onAdd={() => setAdding(true)}
          />
        )}
      </div>
    </Dialog>
  );
}
