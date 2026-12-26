import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useSetAvailabilities } from '@/api/mutations';
import { useToast } from '@/context/ToastContext';
import { menuStatus } from '@/lib/adminMenu';
import type { Dish, DishAvailability } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * Takes a dish off the menu or puts it back in one tap, or several at once: the menu shows it
 * straight away and the message has Undo (each dish as it was). One dish sold out for now also
 * offers Until…, for a time or the rest of today (`onUntil` opens the availability dialog).
 */
export function useSoldOut(onUntil: (dish: Dish) => void) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useSetAvailabilities();

  const send = (dishes: readonly Dish[], to: (dish: Dish) => DishAvailability) =>
    save.mutateAsync({
      branchId: branch.id,
      changes: dishes.map((dish) => ({ slug: dish.slug, availability: to(dish) })),
    });
  const failed = (error?: unknown) =>
    showToast(failedMessage(t, error, t('adminMenu.failed')), { tone: 'error' });

  return (dishes: readonly Dish[], availability: DishAvailability) => {
    const status = menuStatus({ availability });
    void send(dishes, () => availability).then(({ refused }) => {
      const done = dishes.filter((dish) => !refused.includes(dish.slug));
      const one = done.length === 1 ? done[0] : undefined;
      const said = one
        ? t(`adminMenu.availability.toast.${status}`, { dish: one.name })
        : t.plural(`adminMenu.several.done.${status}`, done.length);
      const undo = {
        actionLabel: t('adminMenu.availability.undo'),
        onAction: () =>
          void send(done, (dish) => dish.availability).then((answer) => {
            if (answer.refused.length > 0) failed();
            else if (one) showToast(t('adminMenu.availability.undone', { dish: one.name }));
            else showToast(t.plural('adminMenu.several.undone', done.length));
          }, failed),
      };
      if (refused.length > 0) {
        const names = dishes.filter((dish) => refused.includes(dish.slug)).map((d) => d.name);
        showToast(t('adminMenu.several.some', { done: said, dishes: names.join(', ') }), {
          tone: 'error',
          ...undo,
        });
        return;
      }
      showToast(said, {
        tone: 'success',
        ...undo,
        ...(one && status === 'soldOut'
          ? {
              more: { label: t('adminMenu.availability.until'), onAction: () => onUntil(one) },
            }
          : {}),
      });
    }, failed);
  };
}
