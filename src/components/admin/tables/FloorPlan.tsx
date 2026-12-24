'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useFloorPlan } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, EmptyState } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { floorPath, qrCodesPath, reservationsPath, settingsPath } from '@/lib/adminNav';
import { hasFeature } from '@/lib/adminPlan';
import { legendCounts, openFloor } from '@/lib/adminTables';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { FloorLegendBar } from './FloorLegendBar';
import { FloorTabs } from './FloorTabs';
import { FreeTableButton } from './FreeTableButton';
import { TableCard } from './TableCard';
import styles from './FloorPlan.module.css';

const AssignWaitersDialog = dynamic(
  () => import('./AssignWaitersDialog').then((m) => m.AssignWaitersDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/** Seated times ("26 min") move on this often. */
const SEATED_REFRESH_MS = 30_000;

/** Placeholder tiles while the plan loads. */
const SKELETON_TILES = 8;

/**
 * /admin/dashboard/tables/: the floor plan. One tab per area (Ground floor, First floor,
 * Outdoor…; none when there's only one), the open area's tables counted by state, and a card per table that opens its
 * page; Reservations, QR codes and Edit floor plan (Settings) beside the tabs. The open area is in the address (?floor=), so coming back from a table keeps it.
 * Read from GET /admin/branches/:branchId/tables, polled every 15 s.
 */
export function FloorPlan() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, can, isOff } = useAdminWorkspace();
  const plan = useFloorPlan(branch.id);
  const floorId = useQueryParam('floor');
  const now = useNow(SEATED_REFRESH_MS);
  const [assigning, setAssigning] = useState(false);
  // Table sections are the server's (the mock keeps none), and the package's assign waiter.
  const canAssign =
    can('tables.assign') && isBackendEnabled() && hasFeature(branch, 'assignWaiter');

  let content;
  if (plan.data) {
    const floor = openFloor(plan.data.floors, floorId);
    // One area: its tables, without tabs to choose it.
    const tabs = plan.data.floors.length > 1;
    content = floor && (
      <>
        <div className={cx(styles.bar, !tabs && styles.single)}>
          {tabs && (
            <FloorTabs
              floors={plan.data.floors}
              value={floor.id}
              onChange={(id) => router.replace(floorPath(id), { scroll: false })}
            />
          )}
          <div className={styles.links}>
            {canAssign && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="user"
                onClick={() => setAssigning(true)}
              >
                {t('adminTables.sections.open')}
              </Button>
            )}
            {!isOff('reservations') && (
              <Button href={reservationsPath()} size="sm" variant="secondary" iconStart="calendar">
                {t('adminTables.openReservations')}
              </Button>
            )}
            {can('tables.manage') && (
              <>
                <Button href={qrCodesPath()} size="sm" variant="secondary" iconStart="qr">
                  {t('adminTables.openQr')}
                </Button>
                <Button
                  href={settingsPath('floor-plan')}
                  size="sm"
                  variant="secondary"
                  iconStart="sliders"
                >
                  {t('adminTables.editFloor')}
                </Button>
              </>
            )}
          </div>
        </div>
        <section
          id="floor-panel"
          className={styles.panel}
          {...(tabs
            ? { role: 'tabpanel', 'aria-labelledby': `floor-tab-${floor.id}` }
            : { 'aria-label': floor.name })}
        >
          <FloorLegendBar counts={legendCounts(floor.tables)} />
          {floor.tables.length > 0 ? (
            <ul className={styles.grid}>
              {floor.tables.map((table) => (
                <li key={table.table} className={styles.cell}>
                  <TableCard table={table} now={now} />
                  {/* Paid, still seated: freed in one tap, with Undo. */}
                  {table.status === 'paidSeated' && (
                    <FreeTableButton table={table.table} className={styles.free} />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>{t('adminTables.emptyFloor')}</p>
          )}
        </section>
      </>
    );
  } else if (plan.isError) {
    content = (
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('adminTables.error.title')}
        className={styles.state}
        actions={
          <Button iconStart="refresh" loading={plan.isFetching} onClick={() => plan.refetch()}>
            {t('adminTables.error.retry')}
          </Button>
        }
      >
        {t('adminTables.error.body')}
      </EmptyState>
    );
  } else {
    content = (
      <div className={styles.panel} role="status" aria-label={t('adminTables.loading')}>
        <ul className={styles.grid} aria-hidden="true">
          {Array.from({ length: SKELETON_TILES }, (_, i) => (
            <li key={i} className={styles.skeleton} />
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* The bar above already names the page; the heading is for screen readers. */}
      <h1 className="visually-hidden">{t('adminTables.title')}</h1>
      {content}
      {assigning && <AssignWaitersDialog onClose={() => setAssigning(false)} />}
    </div>
  );
}
