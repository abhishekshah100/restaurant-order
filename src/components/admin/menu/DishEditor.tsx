'use client';

import { useEffect, useRef, useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useAssignStations, useRemoveDish, useSaveDish } from '@/api/mutations';
import { Button, Dialog, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import {
  dishForm,
  dishFormErrors,
  dishInputOf,
  openedPrices,
  withPricesNow,
  type DishForm,
  type DishFormError,
} from '@/lib/adminMenu';
import type { PriceNow } from '@/api/contracts';
import type { MenuCatalog } from '@/lib/menu';
import type { CategoryId, Dish } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlanRefusal } from '../shell/PlanLimit';
import { AddOnsSection } from './editor/AddOnsSection';
import { BasicsSection } from './editor/BasicsSection';
import { ChoicesSection } from './editor/ChoicesSection';
import { DetailsSection } from './editor/DetailsSection';
import { LeaveOutSection } from './editor/LeaveOutSection';
import { PriceSection } from './editor/PriceSection';
import { useMenuStations } from './useMenuStations';
import styles from './editor/Editor.module.css';

/**
 * Adding a dish, or editing one: the basics (name, description, category, veg, picture) and the
 * price or sizes always open; choices, extras, what guests can leave out and details are "+ Add"
 * buttons until a dish uses them. Whether it's available is set from the Menu list (the dish's
 * switch), so it's not here. With preparation stations, where it's made (its category's station
 * unless picked here; saved right after the dish). Problems show when saving, in the section they're in. An existing
 * dish can be removed from the menu.
 */
export function DishEditor({
  menu,
  dish,
  category,
  onClose,
}: {
  menu: MenuCatalog;
  /** The dish to edit; a new dish without it. */
  dish?: Dish;
  /** A new dish's category to start with. */
  category: CategoryId;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const saveDish = useSaveDish();
  const refusal = usePlanRefusal();
  const stations = useMenuStations();
  const assign = useAssignStations();
  // The station picked here ('' = its category's); null until changed.
  const [station, setStation] = useState<string | null>(null);
  const savedStation = (dish && stations?.dishes[dish.slug]) ?? '';
  const [form, setForm] = useState<DishForm>(() => dishForm(dish, category));
  // The prices it opened with; and, when someone changed one meanwhile, what that says.
  const [were, setWere] = useState(() => dish && openedPrices(dish));
  const [priceMoved, setPriceMoved] = useState<string | null>(null);
  // Said beside the price, brought into view (a message over the page would hide Save).
  const priceRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (priceMoved) priceRef.current?.scrollIntoView?.({ block: 'center' });
  }, [priceMoved]);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState(false);
  const errors = tried ? dishFormErrors(form) : [];
  const set = (fields: Partial<DishForm>) => setForm((current) => ({ ...current, ...fields }));
  const message = (error: DishFormError) =>
    errors.includes(error) ? t(`adminMenu.editor.errors.${error}`) : undefined;

  /** Someone changed a price since this opened: it's shown now, the other edits stay. */
  const showPricesNow = (prices: readonly PriceNow[]) => {
    const said = prices.map(({ size, price }) => {
      const name = form.sizes.find((s) => size && s.id === size)?.name;
      return [name, money.formatExact(price ?? 0)].filter(Boolean).join(' ');
    });
    const text = t('adminMenu.editor.priceMoved', { prices: said.join(', ') });
    setForm((current) => withPricesNow(current, prices));
    setWere((all) =>
      all?.map((w) => {
        const now = prices.find((p) => p.size === w.size)?.price;
        return now ? { ...w, price: now } : w;
      }),
    );
    setPriceMoved(text);
  };

  const submit = () => {
    setTried(true);
    if (dishFormErrors(form).length > 0) {
      showToast(t('adminMenu.editor.errors.fix'), { tone: 'error' });
      return;
    }
    saveDish.mutate(
      {
        branchId: branch.id,
        slug: dish?.slug,
        body: {
          ...dishInputOf(form, dish?.availability),
          ...(were ? { pricesWere: were } : {}),
        },
      },
      {
        onSuccess: (saved) => {
          const done = () => {
            showToast(
              dish
                ? t('adminMenu.editor.saved', { dish: saved.name })
                : t('adminMenu.editor.added', { dish: saved.name }),
              { tone: 'success' },
            );
            onClose();
          };
          if (!stations || station === null || station === savedStation) {
            done();
            return;
          }
          assign.mutate(
            { branchId: branch.id, body: { dishes: { [saved.slug]: station || null } } },
            {
              onSuccess: done,
              onError: () => {
                showToast(t('adminMenu.editor.stationFailed'), { tone: 'error' });
                onClose();
              },
            },
          );
        },
        onError: (error) => {
          if (isApiError(error, 'prices_changed')) {
            showPricesNow(error.body?.prices ?? []);
            return;
          }
          showToast(refusal(error) ?? failedMessage(t, error, t('adminMenu.failed')), {
            tone: 'error',
          });
        },
      },
    );
  };

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        presentation="panel"
        className={styles.editor}
        title={
          dish
            ? t('adminMenu.editor.titleEdit', { dish: dish.name })
            : t('adminMenu.editor.titleNew')
        }
        footer={
          <div className={styles.actions}>
            <Button variant="secondary" onClick={onClose}>
              {t('adminMenu.editor.cancel')}
            </Button>
            <Button
              iconStart="check"
              loading={saveDish.isPending || assign.isPending}
              onClick={submit}
            >
              {dish ? t('adminMenu.editor.save') : t('adminMenu.editor.add')}
            </Button>
          </div>
        }
      >
        <form
          className={styles.form}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <BasicsSection form={form} set={set} menu={menu} nameError={message('name')}>
            {stations && (
              <Select
                id="dish-station"
                label={t('adminMenu.editor.station')}
                value={station ?? savedStation}
                onChange={(event) => setStation(event.target.value)}
              >
                <option value="">
                  {t('adminMenu.editor.stationCategory', {
                    station:
                      stations.stations.find(
                        (s) => s.id === (stations.categories[form.categoryId] ?? stations.mainId),
                      )?.name ?? '',
                  })}
                </option>
                {stations.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </BasicsSection>
          <div ref={priceRef}>
            <PriceSection
              form={form}
              set={set}
              error={
                message('price') ??
                message('sizes') ??
                message('sizeNames') ??
                priceMoved ??
                undefined
              }
            />
          </div>
          <ChoicesSection form={form} set={set} error={message('groups')} />
          <AddOnsSection form={form} set={set} error={message('addOns') ?? message('maxAddOns')} />
          <LeaveOutSection form={form} set={set} error={message('removables')} />
          <DetailsSection
            form={form}
            set={set}
            errors={{
              meal: message('meal'),
              serves: message('serves'),
              prepTime: message('prepTime'),
            }}
          />
          {dish && (
            <Button
              variant="ghost"
              iconStart="trash"
              className={styles.remove}
              onClick={() => setRemoving(true)}
            >
              {t('adminMenu.editor.remove')}
            </Button>
          )}
        </form>
      </Dialog>
      {dish && removing && (
        <RemoveDishDialog dish={dish} onCancel={() => setRemoving(false)} onRemoved={onClose} />
      )}
    </>
  );
}

/** "Remove Paneer Tikka?": off the menu for every guest; orders that have it aren't changed. */
function RemoveDishDialog({
  dish,
  onCancel,
  onRemoved,
}: {
  dish: Dish;
  onCancel: () => void;
  onRemoved: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const remove = useRemoveDish();
  return (
    <Dialog
      open
      onClose={onCancel}
      presentation="adaptive"
      title={t('adminMenu.editor.removeTitle', { dish: dish.name })}
      footer={
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onCancel}>
            {t('adminMenu.editor.removeKeep')}
          </Button>
          <Button
            iconStart="trash"
            className={styles.danger}
            loading={remove.isPending}
            onClick={() =>
              remove.mutate(
                { branchId: branch.id, slug: dish.slug },
                {
                  onSuccess: () => {
                    showToast(t('adminMenu.editor.removed', { dish: dish.name }));
                    onRemoved();
                  },
                  onError: () => showToast(t('adminMenu.failed'), { tone: 'error' }),
                },
              )
            }
          >
            {t('adminMenu.editor.removeConfirm')}
          </Button>
        </div>
      }
    >
      <p className={styles.confirm}>{t('adminMenu.editor.removeBody')}</p>
    </Dialog>
  );
}
