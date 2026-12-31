import { useContent } from '@/api/hooks';
import { useArchiveIngredient, useUpdateStockItem } from '@/api/mutations';
import { useTwoTaps } from '@/components/admin/useTwoTaps';
import { Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { Ingredient } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './Inventory.module.css';

/** An ingredient that's saved: track it at this branch, or archive it (two taps). */
export function IngredientActions({
  ingredient,
  onFailed: failed,
  onClose,
}: {
  ingredient: Ingredient;
  onFailed: (error: unknown) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const archive = useArchiveIngredient();
  const twoTaps = useTwoTaps();
  const track = useUpdateStockItem();
  return (
    <div className={styles.actions}>
      {!ingredient.tracked && (
        <Button
          variant="secondary"
          iconStart="plus"
          loading={track.isPending}
          onClick={() =>
            track.mutate(
              { branchId: branch.id, ingredientId: ingredient.id, body: { tracked: true } },
              {
                onSuccess: () => {
                  showToast(t('adminInventory.ingredients.nowTracked', { name: ingredient.name }), {
                    tone: 'success',
                  });
                  onClose();
                },
                onError: failed,
              },
            )
          }
        >
          {t('adminInventory.ingredients.track')}
        </Button>
      )}
      <Button
        variant={twoTaps.isArmed('archive') ? 'primary' : 'ghost'}
        iconStart="trash"
        loading={archive.isPending}
        onClick={() =>
          twoTaps.tap(
            () =>
              archive.mutate(
                { branchId: branch.id, id: ingredient.id },
                {
                  onSuccess: () => {
                    showToast(t('adminInventory.ingredients.archived', { name: ingredient.name }), {
                      tone: 'success',
                    });
                    onClose();
                  },
                  onError: failed,
                },
              ),
            'archive',
          )
        }
      >
        {twoTaps.isArmed('archive')
          ? t('adminInventory.ingredients.archiveConfirm')
          : t('adminInventory.ingredients.archive')}
      </Button>
    </div>
  );
}
