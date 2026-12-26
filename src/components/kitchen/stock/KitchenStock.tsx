'use client';

import dynamic from 'next/dynamic';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { useState } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { useContent } from '@/api/hooks';
import { MenuDishRow } from '@/components/admin/menu/MenuDishRow';
import { SeveralDishes } from '@/components/admin/menu/SeveralDishes';
import { useSoldOut } from '@/components/admin/menu/useSoldOut';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { Chip, EmptyState, Icon, SearchField } from '@/components/ui';
import { hasFeature } from '@/lib/adminPlan';
import {
  MENU_STATUS_FILTERS,
  menuCounts,
  menuSections,
  type MenuStatusFilter,
} from '@/lib/adminMenu';
import type { CategoryId, Dish } from '@/types/menu';
import { StatTiles, type StatTile } from '../StatTiles';
import { KitchenIngredients } from './KitchenIngredients';
import { UseFirst } from './UseFirst';
import styles from './KitchenStock.module.css';

// Popups: each downloaded the first time it opens.
const AvailabilityDialog = dynamic(
  () => import('@/components/admin/menu/AvailabilityDialog').then((m) => m.AvailabilityDialog),
  {
    ssr: false,
    loading: () => <LoadingSignal />,
  },
);

/**
 * /admin/kitchen-dashboard/stock/: what the kitchen can make. Every dish by station with whether
 * guests can order it; the switch marks one sold out or puts it back in a tap, the state opens
 * how (until a time, off today, its sizes), and a few narrowed down can be marked together. The
 * same dishes, dialog and endpoint as the admin Menu page (PATCH
 * …/menu/dishes/:slug/availability), without editing: guests and waiters see the change within a
 * minute, and orders with it are refused.
 */
export function KitchenStock() {
  const t = useContent('kitchen');
  const common = useContent('common');
  const { region, branch } = useAdminWorkspace();
  const { menu, error } = useBranchMenu(region);
  const [status, setStatus] = useState<MenuStatusFilter>('all');
  const [station, setStation] = useState<CategoryId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<{ dish: Dish; until?: boolean } | null>(null);
  const setAvailability = useSoldOut((dish) => setOpen({ dish, until: true }));

  let content;
  if (menu) {
    const counts = menuCounts(menu.dishes);
    const sections = menuSections(menu, { status, category: station, query });
    const narrowed = status !== 'all' || station !== 'all' || query.trim() !== '';
    const tiles: StatTile[] = [
      { id: 'all', label: t('stock.summary.all'), value: String(counts.all), icon: 'menu' },
      {
        id: 'available',
        label: t('stock.summary.available'),
        value: String(counts.available),
        icon: 'checkc',
      },
      {
        id: 'soldOut',
        label: t('stock.summary.soldOut'),
        value: String(counts.soldOut),
        icon: 'alert',
        tone: counts.soldOut > 0 ? 'alert' : undefined,
      },
      {
        id: 'offToday',
        label: t('stock.summary.offToday'),
        value: String(counts.offToday),
        icon: 'clock',
      },
    ];

    content = (
      <>
        <p className={styles.intro}>{t('stock.intro')}</p>
        <StatTiles tiles={tiles} label={t('stock.summary.label')} />
        {/* Ingredients are inventory's: only where the package has it. */}
        {hasFeature(branch, 'inventory') && (
          <>
            <UseFirst />
            <KitchenIngredients />
          </>
        )}

        <section className={styles.panel} aria-label={t('stock.title')}>
          <div className={styles.tools}>
            <SearchField
              value={query}
              onChange={setQuery}
              label={t('stock.search')}
              placeholder={t('stock.search')}
            />
            <div className={styles.chips} role="group" aria-label={t('stock.status')}>
              {MENU_STATUS_FILTERS.map((f) => (
                <Chip key={f} pressed={status === f} count={counts[f]} onClick={() => setStatus(f)}>
                  {common(`adminMenu.filters.${f}`)}
                </Chip>
              ))}
            </div>
            {!query.trim() && (
              <div className={styles.chips} role="group" aria-label={t('stock.stations')}>
                <Chip pressed={station === 'all'} onClick={() => setStation('all')}>
                  {t('stock.allStations')}
                </Chip>
                {menu.categories.map((c) => (
                  <Chip key={c.id} pressed={station === c.id} onClick={() => setStation(c.id)}>
                    {c.shortName ?? c.name}
                  </Chip>
                ))}
              </div>
            )}
          </div>

          {narrowed && (
            <SeveralDishes
              dishes={sections.flatMap((section) => section.dishes)}
              onChange={setAvailability}
            />
          )}

          {sections.length > 0 ? (
            sections.map((section) => (
              <section
                key={section.id}
                className={styles.section}
                aria-label={section.name || t('stock.results')}
              >
                {section.name && (
                  <h2 className={styles.sectionTitle}>
                    {section.name}
                    <span className={styles.sectionCount}>{section.dishes.length}</span>
                  </h2>
                )}
                <ul className={styles.list}>
                  {section.dishes.map((dish) => (
                    <MenuDishRow
                      key={dish.slug}
                      dish={dish}
                      onSwitch={(on) =>
                        setAvailability([dish], { status: on ? 'available' : 'sold-out' })
                      }
                      onAvailability={() => setOpen({ dish })}
                    />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon} aria-hidden="true">
                <Icon name="menu" size="md" />
              </span>
              <p className={styles.emptyTitle}>{t('stock.empty.title')}</p>
              <p className={styles.emptyBody}>
                {query.trim()
                  ? t('stock.empty.search', { query: query.trim() })
                  : t(`stock.empty.${status}`)}
              </p>
            </div>
          )}
        </section>

        {open && (
          <AvailabilityDialog
            dish={open.dish}
            initial={open.until ? 'soldOutUntil' : undefined}
            onClose={() => setOpen(null)}
          />
        )}
      </>
    );
  } else if (error) {
    content = (
      <EmptyState icon="wifioff" tone="err" title={t('stock.failed')} className={styles.state}>
        {t('error.body')}
      </EmptyState>
    );
  } else {
    content = <div className={styles.skeleton} role="status" aria-label={t('stock.loading')} />;
  }

  return (
    <div className={styles.page}>
      <h1 className="visually-hidden">{t('stock.title')}</h1>
      {content}
    </div>
  );
}
