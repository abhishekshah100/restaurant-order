'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useKitchenReport } from '@/api/hooks';
import { Button, Chip, EmptyState, Tabs } from '@/components/ui';
import { useQueryParam } from '@/hooks/useQueryParam';
import { kitchenTimesPath, kitchenTodayPath, stockReportPath } from '@/lib/adminNav';
import { hasFeature } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import { dayCount, type DayRange } from '@/lib/dayRange';
import { rangeText } from '@/lib/salesReport';
import {
  ReportDays,
  ReportMissing,
  ReportPeriod,
  ReportPeriods,
  useReportDays,
} from '../sales/ReportPageParts';
import { ReportSkeleton } from '../sales/ReportSections';
import styles from '../sales/Sales.module.css';
import { useSpanBefore } from '../sales/useSpanBefore';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { KitchenTimesReport } from './KitchenTimesReport';

// The kitchen's own page of its day (and its copy): downloaded when Today so far opens.
const KitchenDay = dynamic(
  () => import('@/components/kitchen/activity/KitchenActivity').then((m) => m.KitchenDay),
  { ssr: false, loading: () => <ReportSkeleton /> },
);

/**
 * Reports › Kitchen report (`reports.view`, plan feature `kitchenActivity`), two views: today so
 * far (?view=today: the kitchen's own Activity, live) and the times on any days (the page itself,
 * so older links open as before). Wastage is one tap away for those who see it.
 */
export function KitchenTimesPage() {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const today = useQueryParam('view') === 'today';
  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>{t('adminKitchenTimes.title')}</h1>
          <p className={styles.branchLine}>{branch.name}</p>
        </div>
        {hasFeature(branch, 'inventory') && can('inventory.view', 'inventory.wastage') && (
          <Button href={stockReportPath('wastage')} variant="secondary" size="sm" iconStart="trash">
            {t('adminKitchenTimes.wastage')}
          </Button>
        )}
      </header>
      <Tabs
        label={t('adminKitchenTimes.views.label')}
        value={today ? 'today' : 'days'}
        items={[
          { id: 'days', label: t('adminKitchenTimes.views.days'), href: kitchenTimesPath() },
          { id: 'today', label: t('adminKitchenTimes.views.today'), href: kitchenTodayPath() },
        ]}
      />
      {today ? (
        // Its copy is read on first use: suspend here, not the shell around the page.
        <Suspense fallback={<ReportSkeleton />}>
          <KitchenDay />
        </Suspense>
      ) : (
        <KitchenTimes />
      )}
    </div>
  );
}

/**
 * Times by day (backend only): how long the kitchen took on the days picked, against the span
 * before: from order to ready, the wait before cooking, late tickets, by day, by hour, by
 * station, and the slowest dishes. The same days, presets and cards as Sales; the days and the
 * station live in the address.
 */
function KitchenTimes() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock } = useAdminWorkspace();
  const { today, range, presets } = useReportDays();
  const station = useQueryParam('station') ?? undefined;
  const [custom, setCustom] = useState(false);
  const spanBefore = useSpanBefore();
  const report = useKitchenReport(isBackendEnabled() ? branch.id : undefined, {
    ...range,
    station,
  });
  const goTo = (next: DayRange, at: string | undefined = station) =>
    router.replace(kitchenTimesPath(next, at), { scroll: false });

  const period = (r: DayRange) => rangeText(r.from, r.to, clock.calendar);
  const days = dayCount(range);
  const data = report.data;
  // Nothing before within the package's history: no days to compare with.
  const compared = data && data.previous.from <= data.previous.to;

  if (!isBackendEnabled()) {
    return (
      <EmptyState icon="flame" tone="neutral" title={t('adminKitchenTimes.needsServer.title')}>
        {t('adminKitchenTimes.needsServer.body')}
      </EmptyState>
    );
  }

  return (
    <>
      <ReportPeriods>
        <ReportPeriod kind="showing">
          <strong>{period(range)}</strong>
          <span>{t.plural('adminSales.periods.days', days)}</span>
        </ReportPeriod>
        {compared && (
          <ReportPeriod kind="compared">
            <strong>{period(data.previous)}</strong>
            <span>{spanBefore.justBefore(dayCount(data.previous), data.previous.upTo)}</span>
          </ReportPeriod>
        )}
      </ReportPeriods>

      <ReportDays
        id="kitchen-times-days"
        label={t('adminKitchenTimes.presetsLabel')}
        presets={presets}
        range={range}
        today={today}
        own={custom}
        onOwn={setCustom}
        ownIfNone
        onPick={goTo}
      />

      {data && data.stations.length > 0 && (
        <div
          className={styles.views}
          role="group"
          aria-label={t('adminKitchenTimes.stations.filter')}
        >
          <Chip
            pressed={station === undefined}
            onClick={() => router.replace(kitchenTimesPath(range), { scroll: false })}
          >
            {t('adminKitchenTimes.stations.all')}
          </Chip>
          {data.stations.map((s) => (
            <Chip key={s.id} pressed={station === s.id} onClick={() => goTo(range, s.id)}>
              {s.name}
            </Chip>
          ))}
        </div>
      )}

      {data ? (
        <div className={cx(styles.body, report.isPlaceholderData && styles.refreshing)}>
          <KitchenTimesReport data={data} onPick={goTo} />
        </div>
      ) : (
        <ReportMissing
          report={report}
          action={
            // A saved link to a station removed since: back to whole tickets.
            station === undefined ? undefined : (
              <Button
                variant="secondary"
                onClick={() => router.replace(kitchenTimesPath(range), { scroll: false })}
              >
                {t('adminKitchenTimes.stations.backToAll')}
              </Button>
            )
          }
        />
      )}
    </>
  );
}
