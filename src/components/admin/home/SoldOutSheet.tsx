'use client';

import { useState } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { useContent } from '@/api/hooks';
import { Dialog, DishVegMark, SearchField, Skeleton } from '@/components/ui';
import type { Dish } from '@/types/menu';
import { AvailabilityDialog } from '../menu/AvailabilityDialog';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './SoldOutSheet.module.css';

/**
 * Mark sold out from the home: search the menu, tap a dish, then the menu's own until-when
 * choices (starting at Sold out). The sheet gives way to that dialog, never under it; the saved
 * message has Undo.
 */
export function SoldOutSheet({ onClose }: { onClose: () => void }) {
  const t = useContent('common');
  const { region } = useAdminWorkspace();
  const { menu } = useBranchMenu(region);
  const [search, setSearch] = useState('');
  const [dish, setDish] = useState<Dish | null>(null);

  if (dish)
    return (
      <AvailabilityDialog
        dish={dish}
        initial={dish.availability.status === 'available' ? 'soldOut' : undefined}
        onClose={onClose}
      />
    );

  const q = search.trim().toLowerCase();
  const dishes = (menu?.dishes ?? []).filter((d) => !q || d.name.toLowerCase().includes(q));
  const state = (d: Dish) => {
    const a = d.availability;
    if (a.status === 'sold-out')
      return a.backAt
        ? t('adminHome.soldOut.backAt', { time: a.backAt })
        : t('adminHome.soldOut.soldOut');
    if (a.status === 'unavailable-today') return t('adminHome.soldOut.today');
    return null;
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminHome.soldOutSheet.title')}
      description={t('adminHome.soldOutSheet.body')}
    >
      <div className={styles.body}>
        <SearchField
          id="soldout-search"
          value={search}
          onChange={setSearch}
          label={t('adminHome.soldOutSheet.search')}
          placeholder={t('adminHome.soldOutSheet.search')}
          autoFocus
        />
        {!menu ? (
          <Skeleton shape="block" width="100%" height={180} />
        ) : dishes.length === 0 ? (
          <p className="t-small c2">{t('adminHome.soldOutSheet.none')}</p>
        ) : (
          <ul className={styles.list}>
            {dishes.map((d) => {
              const off = state(d);
              return (
                <li key={d.slug}>
                  <button
                    type="button"
                    className={styles.dish}
                    aria-label={t('adminHome.soldOutSheet.pick', { dish: d.name })}
                    onClick={() => setDish(d)}
                  >
                    <DishVegMark dish={d} />
                    <span className={styles.name}>{d.name}</span>
                    {off && <span className={styles.off}>{off}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
