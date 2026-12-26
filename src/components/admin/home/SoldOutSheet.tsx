'use client';

import { useState } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { useContent } from '@/api/hooks';
import { Button, Dialog, DishVegMark, SearchField, Skeleton } from '@/components/ui';
import { menuStatus } from '@/lib/adminMenu';
import type { Dish, DishAvailability } from '@/types/menu';
import { SeveralDialog } from '../menu/SeveralDishes';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './SoldOutSheet.module.css';

/**
 * Mark sold out from the home: search the menu and tap the dish that ran out; it's sold out at
 * once and the sheet closes (the message has Undo, and Until…). A search that finds several can
 * mark them together. One already off opens how it's off, to change it or put it back.
 */
export function SoldOutSheet({
  onChange,
  onOpen,
  onClose,
}: {
  onChange: (dishes: readonly Dish[], availability: DishAvailability) => void;
  /** A dish already off, tapped: the menu's availability dialog. */
  onOpen: (dish: Dish) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { region } = useAdminWorkspace();
  const { menu } = useBranchMenu(region);
  const [search, setSearch] = useState('');
  const [several, setSeveral] = useState<readonly Dish[] | null>(null);

  // The sheet gives way to the ticked list, never under it.
  if (several) {
    return <SeveralDialog kind="soldOut" dishes={several} onChange={onChange} onClose={onClose} />;
  }

  const q = search.trim().toLowerCase();
  const dishes = (menu?.dishes ?? []).filter((d) => !q || d.name.toLowerCase().includes(q));
  const on = dishes.filter((d) => menuStatus(d) === 'available');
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
        {q && on.length > 1 && (
          <Button size="sm" variant="secondary" iconStart="xc" onClick={() => setSeveral(on)}>
            {t('adminMenu.several.soldOut', { count: on.length })}
          </Button>
        )}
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
                    aria-label={t(
                      off ? 'adminHome.soldOutSheet.pick' : 'adminHome.soldOutSheet.mark',
                      {
                        dish: d.name,
                      },
                    )}
                    onClick={() => {
                      if (off) {
                        onOpen(d);
                        return;
                      }
                      onClose();
                      onChange([d], { status: 'sold-out' });
                    }}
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
