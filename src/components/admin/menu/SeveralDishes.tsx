'use client';

import { useState, type ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Chip, Dialog, DishVegMark } from '@/components/ui';
import { menuStatus } from '@/lib/adminMenu';
import type { Dish, DishAvailability } from '@/types/menu';
import styles from './SeveralDishes.module.css';

type OnChange = (dishes: readonly Dish[], availability: DishAvailability) => void;

/** Dishes to take off (sold out), or to put back, together. */
interface Several {
  kind: 'soldOut' | 'back';
  dishes: readonly Dish[];
}

const onMenu = (dish: Dish) => menuStatus(dish) === 'available';

/**
 * Several dishes at once, over a list staff have narrowed down (a search, a category, a state):
 * "Mark 8 sold out" and "Put 3 back", each when there are two or more to change.
 */
export function SeveralDishes({
  dishes,
  onChange,
  extra,
}: {
  /** The dishes listed. */
  dishes: readonly Dish[];
  onChange: OnChange;
  /** Another button for the same dishes (Menu: Change prices). */
  extra?: ReactNode;
}) {
  const t = useContent('common');
  const [open, setOpen] = useState<Several | null>(null);
  const on = dishes.filter(onMenu);
  const off = dishes.filter((dish) => !onMenu(dish));

  return (
    <>
      {(on.length > 1 || off.length > 1 || extra) && (
        <div className={styles.bar}>
          {on.length > 1 && (
            <Button
              size="sm"
              variant="secondary"
              iconStart="xc"
              onClick={() => setOpen({ kind: 'soldOut', dishes: on })}
            >
              {t('adminMenu.several.soldOut', { count: on.length })}
            </Button>
          )}
          {off.length > 1 && (
            <Button
              size="sm"
              variant="secondary"
              iconStart="refresh"
              onClick={() => setOpen({ kind: 'back', dishes: off })}
            >
              {t('adminMenu.several.back', { count: off.length })}
            </Button>
          )}
          {extra}
        </div>
      )}
      {open && <SeveralDialog {...open} onChange={onChange} onClose={() => setOpen(null)} />}
    </>
  );
}

/** The dishes to change, all ticked: untick any, say for how long, then one tap for the rest. */
export function SeveralDialog({
  kind,
  dishes,
  onChange,
  onClose,
}: Several & { onChange: OnChange; onClose: () => void }) {
  const t = useContent('common');
  /** Unticked. */
  const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set());
  const [today, setToday] = useState(false);
  const picked = dishes.filter((dish) => !left.has(dish.slug));

  const tick = (slug: string, on: boolean) =>
    setLeft((all) => {
      const next = new Set(all);
      if (on) next.delete(slug);
      else next.add(slug);
      return next;
    });

  const submit = () => {
    onClose();
    onChange(picked, {
      status: kind === 'back' ? 'available' : today ? 'unavailable-today' : 'sold-out',
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t(`adminMenu.several.title.${kind}`)}
      description={t('adminMenu.several.hint')}
      footer={
        <Button block iconStart="check" disabled={picked.length === 0} onClick={submit}>
          {t(`adminMenu.several.${kind}`, { count: picked.length })}
        </Button>
      }
    >
      <div className={styles.body}>
        <div className={styles.head}>
          {kind === 'soldOut' && (
            <div className={styles.chips} role="group" aria-label={t('adminMenu.several.howLong')}>
              <Chip pressed={!today} onClick={() => setToday(false)}>
                {t('adminMenu.several.now')}
              </Chip>
              <Chip pressed={today} onClick={() => setToday(true)}>
                {t('adminMenu.several.today')}
              </Chip>
            </div>
          )}
          <button
            type="button"
            className={styles.all}
            onClick={() =>
              setLeft(new Set(picked.length > 0 ? dishes.map((dish) => dish.slug) : []))
            }
          >
            {t(picked.length > 0 ? 'adminMenu.several.untickAll' : 'adminMenu.several.tickAll')}
          </button>
        </div>
        <ul className={styles.list}>
          {dishes.map((dish) => (
            <li key={dish.slug}>
              <label className={styles.dish}>
                <input
                  type="checkbox"
                  checked={!left.has(dish.slug)}
                  onChange={(event) => tick(dish.slug, event.target.checked)}
                />
                <DishVegMark dish={dish} />
                <span className={styles.name}>{dish.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}
