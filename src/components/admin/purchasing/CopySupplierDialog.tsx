'use client';

import { useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useAdminBranches, useContent } from '@/api/hooks';
import { useCopySupplier } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { hasFeature } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import type { Supplier } from '@/types/purchasing';
import { canAt, useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './Purchasing.module.css';

/**
 * The branches a supplier can be added to (Inventory Advanced): the others in the same currency
 * (prices go as they are), where the staff member manages buying and not locked by the plan.
 * None: Add to other branches isn't offered.
 */
export function useCopyTargets() {
  const { branch, region } = useAdminWorkspace();
  const all = useAdminBranches().data ?? [];
  if (!hasFeature(branch, 'inventoryAdvanced')) return [];
  return all.filter(
    (b) =>
      b.id !== branch.id &&
      b.currencyCode === region.currency.code &&
      b.plan?.branchLocked !== true &&
      canAt(b)('purchase.manage'),
  );
}

/** Add to other branches: the supplier and what they sell go to the branches ticked. */
export function CopySupplierDialog({
  supplier,
  onClose,
}: {
  supplier: Supplier;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const copy = useCopySupplier();
  const branches = useCopyTargets();
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const add = () =>
    copy.mutate(
      { branchId: branch.id, id: supplier.id, branchIds: [...picked] },
      {
        onSuccess: () => {
          showToast(
            t.plural('adminPurchasing.suppliers.copied', picked.size, { name: supplier.name }),
            {
              tone: 'success',
            },
          );
          onClose();
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminInventory.errors.failed')), { tone: 'error' }),
      },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminPurchasing.suppliers.copy')}
      footer={
        <Button
          block
          iconStart="check"
          disabled={picked.size === 0}
          loading={copy.isPending}
          onClick={add}
        >
          {t.plural('adminPurchasing.suppliers.copyAdd', Math.max(picked.size, 1))}
        </Button>
      }
    >
      <section className={styles.editorBlock}>
        <p className={styles.muted}>{t('adminPurchasing.suppliers.copyHint')}</p>
        <ul className={styles.items}>
          {branches.map((b) => {
            const on = picked.has(b.id);
            return (
              <li key={b.id} className={cx(styles.item, on && styles.itemOn)}>
                <label className={styles.pickRow}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      setPicked((all) => {
                        const next = new Set(all);
                        if (next.has(b.id)) next.delete(b.id);
                        else next.add(b.id);
                        return next;
                      })
                    }
                  />
                  <span className={styles.itemName}>{b.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
      </section>
    </Dialog>
  );
}
