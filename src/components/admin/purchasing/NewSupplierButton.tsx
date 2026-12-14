'use client';

import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import type { Supplier } from '@/types/purchasing';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { SupplierDialog } from './SupplierDialog';

/**
 * "New supplier" beside a supplier picker (an order, a delivery): adds one on the spot without
 * leaving the form, then hands it back to be picked. Their list fills itself from what's ordered
 * and delivered. Buyers only.
 */
export function NewSupplierButton({
  onAdded,
  className,
}: {
  onAdded: (supplier: Supplier) => void;
  className?: string;
}) {
  const t = useContent('common');
  const { can } = useAdminWorkspace();
  const [open, setOpen] = useState(false);
  if (!can('purchase.manage')) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        iconStart="plus"
        {...(className ? { className } : {})}
        onClick={() => setOpen(true)}
      >
        {t('adminPurchasing.suppliers.new')}
      </Button>
      {open && (
        <SupplierDialog
          quick
          onSaved={(saved) => {
            onAdded(saved);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
