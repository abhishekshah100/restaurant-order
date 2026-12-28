'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useKitchenReport } from '@/api/hooks';
import { Button, Chip, EmptyState, Icon, Tabs } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { kitchenTimesPath, kitchenTodayPath, stockReportPath } from '@/lib/adminNav';
import { hasFeature } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import {
  dayCount,
  firstDay,
  parseDayRange,
  shiftDay,
  withPlanHistory,
  type DayRange,
} from '@/lib/dayRange';
import { SALES_LIMITS, presetOf, rangeText, salesPresets } from '@/lib/salesReport';
import { DateRangeFilter } from '../DateRangeFilter';
import { ReportSkeleton } from '../sales/ReportSections';
import styles from '../sales/Sales.module.css';
import { useSpanBefore } from '../sales/useSpanBefore';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlanRefusal } from '../shell/PlanLimit';
import { KitchenTimesReport } from './KitchenTimesReport';

// The kitchen's own page of its day (and its copy): downloaded when Today so far opens.
const KitchenDay = dynamic(
  () => import('@/components/kitchen/activity/KitchenActivity').then((m) => m.KitchenDay),
  { ssr: false, loading: () => <ReportSkeleton /> },
);

const DEFAULT_DAYS = 7;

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
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const fromParam = useQueryParam('from');
  const toParam = useQueryParam('to');
  const station = useQueryParam('station') ?? undefined;
  const range: DayRange =
    fromParam || toParam
      ? parseDayRange(fromParam, toParam, today, SALES_LIMITS)
      : { from: shiftDay(today, -(DEFAULT_DAYS - 1)), to: today };
  // Quick ranges within the package's History days.
  const planDays = branch.plan?.limits.reportDays ?? null;
  const planFirst =
    planDays === null ? null : firstDay(today, withPlanHistory(undefined, planDays));
  const presets = salesPresets(today, branch.fiscalYears, clock.calendar).filter(
    (p) => planFirst === null || p.range.from >= planFirst,
  );
  const preset = presetOf(presets, range);
  const [custom, setCustom] = useState(false);
  const refusal = usePlanRefusal();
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
      <dl className={styles.periods} aria-label={t('adminSales.periods.label')}>
        <div className={cx(styles.period, styles.periodNow)}>
          <dt>
            <Icon name="calendar" size="xs" />
            {t('adminSales.periods.showing')}
          </dt>
          <dd>
            <strong>{period(range)}</strong>
            <span>{t.plural('adminSales.periods.days', days)}</span>
          </dd>
        </div>
        {compared && (
          <div className={styles.period}>
            <dt>
              <Icon name="history" size="xs" />
              {t('adminSales.periods.compared')}
            </dt>
            <dd>
              <strong>{period(data.previous)}</strong>
              <span>{spanBefore.justBefore(dayCount(data.previous), data.previous.upTo)}</span>
            </dd>
          </div>
        )}
      </dl>

      <div className={styles.filters}>
        <div
          className={styles.presets}
          role="group"
          aria-label={t('adminKitchenTimes.presetsLabel')}
        >
          {presets.map((p) => (
            <Chip
              key={p.key}
              pressed={!custom && preset?.key === p.key}
              onClick={() => {
                setCustom(false);
                goTo(p.range);
              }}
            >
              {t(`adminSales.presets.${p.key}`, { label: p.label ?? '' })}
            </Chip>
          ))}
          <Chip pressed={custom || !preset} onClick={() => setCustom((open) => !open)}>
            {t('adminSales.presets.custom')}
          </Chip>
        </div>
        {(custom || !preset) && (
          <DateRangeFilter
            id="kitchen-times-days"
            planHistory
            range={range}
            today={today}
            limits={SALES_LIMITS}
            onChange={goTo}
          />
        )}
      </div>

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
      ) : report.isError && refusal(report.error) ? (
        // Further back than the package's report history: say so, not "try again".
        <EmptyState icon="lock" tone="brand" title={refusal(report.error)} />
      ) : report.isError ? (
        <EmptyState
          icon="alert"
          tone="err"
          title={t('adminSales.failed.title')}
          actions={
            station === undefined ? (
              <Button variant="secondary" iconStart="refresh" onClick={() => void report.refetch()}>
                {t('adminSales.failed.retry')}
              </Button>
            ) : (
              // A saved link to a station removed since: back to whole tickets.
              <Button
                variant="secondary"
                onClick={() => router.replace(kitchenTimesPath(range), { scroll: false })}
              >
                {t('adminKitchenTimes.stations.backToAll')}
              </Button>
            )
          }
        >
          {t('adminSales.failed.body')}
        </EmptyState>
      ) : (
        <ReportSkeleton />
      )}
    </>
  );
}
