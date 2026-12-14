'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useContent, useIngredients } from '@/api/hooks';
import { Button } from '@/components/ui';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import type { Ingredient } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

const IngredientDialog = dynamic(
  () => import('./IngredientDialog').then((m) => m.IngredientDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/**
 * "New ingredient" beside an item picker (a recipe, an order, a delivery): adds one on the spot
 * without leaving the form, then hands it back to be picked. Inventory managers only.
 */
export function NewIngredientButton({
  onAdded,
  className,
}: {
  onAdded: (ingredient: Ingredient) => void;
  className?: string;
}) {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const allowed = can('inventory.manage');
  const [open, setOpen] = useState(false);
  const list = useIngredients(branch.id, allowed && open).data;
  if (!allowed) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        iconStart="plus"
        {...(className ? { className } : {})}
        onClick={() => setOpen(true)}
      >
        {t('adminInventory.ingredients.new')}
      </Button>
      {open && list && (
        <IngredientDialog
          categories={list.categories}
          ingredients={list.ingredients}
          onCreated={onAdded}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
