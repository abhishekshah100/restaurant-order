'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useProfitLoss } from '@/api/hooks';
import { EmptyState, IconButton } from '@/components/ui';
import { useAddressDays } from '@/hooks/useAddressDays';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { profitLossPath } from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { dayCount, firstDay, withPlanHistory, type DayRange } from '@/lib/dayRange';
import { monthSteps, monthsBefore, periodName, wholeMonths } from '@/lib/profitLoss';
import { SALES_LIMITS, salesPresets } from '@/lib/salesReport';
import {
  ReportActions,
  ReportDays,
  ReportMissing,
  ReportPeriod,
  ReportPeriods,
} from '../sales/ReportPageParts';
import sales from '../sales/Sales.module.css';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ProfitLoss.module.css';
import { ProfitLossReport, type Compared } from './ProfitLossReport';
import { useProfitLossExport } from './useProfitLossExport';

/** Rent and salaries come by the month, so whole months lead; the first one is what it opens on. */
const PRESETS = ['lastMonth', 'thisMonth', 'thisFy', 'lastFy'] as const;

const BASES = ['used', 'bought'] as const;

/**
 * Reports › Profit & loss (`profit.view`, plan feature `expenses`, backend only): what the branch
 * earned on the days picked, what food and running costs took, and what was left. Opens on last
 * month, in the branch's calendar, against the month before (days still running compare with
 * none: rent and salaries may not be in). The days and the way food is counted live in the
 * address, so a report can be bookmarked or shared.
 */
export function ProfitLossPage() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock, filePrefix } = useAdminWorkspace();
  const { calendar } = clock;
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  // As far back as the package's History days let it.
  const first = firstDay(
    today,
    withPlanHistory(SALES_LIMITS, branch.plan?.limits.reportDays ?? null),
  );
  const spans = salesPresets(today, branch.fiscalYears, calendar);
  const presets = PRESETS.flatMap((key) =>
    spans.filter((p) => p.key === key && p.range.from >= first),
  );
  const foodParam = useQueryParam('food');
  const food = BASES.find((basis) => basis === foodParam);
  const range: DayRange = useAddressDays(today, SALES_LIMITS) ??
    presets[0]?.range ?? { from: first, to: today };
  const [custom, setCustom] = useState(false);
  const goTo = (next: DayRange, counted = food) =>
    router.replace(profitLossPath(next, counted), { scroll: false });

  const limits = { today, first, calendar };
  const branchId = isBackendEnabled() ? branch.id : undefined;
  const report = useProfitLoss(branchId, { ...range, food });
  const { data } = report;

  // The months before the ones on screen, food counted the same way. Taken from the report itself:
  // while other days load the last report stays up, with its own months before.
  const before = data ? monthsBefore(data, limits) : null;
  const basis = data?.food?.basis;
  const earlier = useProfitLoss(
    branchId,
    before && !report.isPlaceholderData ? { ...before, food: basis } : undefined,
  );
  const months = before ? wholeMonths(before, calendar) : 0;
  const matches =
    earlier.data?.from === before?.from &&
    earlier.data?.to === before?.to &&
    earlier.data?.food?.basis === basis;
  const failed = !matches && earlier.isError;
  const compared: Compared | null =
    before && !failed
      ? {
          days: before,
          span: t.plural('adminProfitLoss.periods.before', months),
          data: (matches && earlier.data) || null,
        }
      : null;
  /** Everything's in: what's printed or saved is what the page will say. */
  const ready = data && !report.isPlaceholderData && (!compared || compared.data);

  const exportReport = useProfitLossExport();

  if (!isBackendEnabled()) {
    return (
      <div className={sales.page}>
        <h1 className={sales.title}>{t('adminProfitLoss.title')}</h1>
        <EmptyState icon="scales" tone="neutral" title={t('adminProfitLoss.needsServer.title')}>
          {t('adminProfitLoss.needsServer.body')}
        </EmptyState>
      </div>
    );
  }

  const period = (days: DayRange) => periodName(days, calendar);
  const steps = monthSteps(range, limits);
  const stepped = steps.before !== undefined || steps.after !== undefined;
  const running = range.to >= today;
  // For the days picked, whether or not their report is in yet.
  const pickedBefore = monthsBefore(range, limits);
  const picked = wholeMonths(range, calendar);
  /** Why there's nothing to compare with, if so. */
  const alone = pickedBefore
    ? failed && t('adminProfitLoss.periods.failed', { period: period(pickedBefore) })
    : running
      ? t('adminProfitLoss.periods.notYet')
      : picked === 0
        ? t('adminProfitLoss.periods.notMonths')
        : t.plural('adminProfitLoss.periods.tooOld', picked);

  const step = (to: DayRange | undefined, icon: 'back' | 'arrow', label: 'before' | 'after') => (
    <IconButton
      icon={icon}
      size="sm"
      label={t(`adminProfitLoss.steps.${label}`)}
      disabled={!to}
      onClick={() => {
        setCustom(false);
        if (to) goTo(to);
      }}
    />
  );

  const fileName = (days: DayRange) =>
    t('adminProfitLoss.export.file', { branch: filePrefix, from: days.from, to: days.to });
  return (
    <div className={sales.page}>
      <header className={sales.head}>
        <div className={sales.titleBlock}>
          <h1 className={sales.title}>{t('adminProfitLoss.title')}</h1>
          <p className={sales.branchLine}>{branch.name}</p>
          <ReportPeriods>
            <ReportPeriod kind="showing">
              <div className={cx(stepped && styles.stepper)}>
                {stepped && step(steps.before, 'back', 'before')}
                <div className={styles.days}>
                  <strong>{period(range)}</strong>
                  <span>
                    {running
                      ? t('adminProfitLoss.periods.running')
                      : t.plural('adminSales.periods.days', dayCount(range))}
                  </span>
                </div>
                {stepped && step(steps.after, 'arrow', 'after')}
              </div>
            </ReportPeriod>
            {pickedBefore && !failed && (
              <ReportPeriod kind="compared">
                <div className={styles.days}>
                  <strong>{period(pickedBefore)}</strong>
                  <span>{t.plural('adminProfitLoss.periods.before', picked)}</span>
                </div>
              </ReportPeriod>
            )}
          </ReportPeriods>
          {alone && <p className={sales.compared}>{alone}</p>}
        </div>
        <ReportActions
          ready={!!ready}
          onExport={() => data && exportReport(data, compared, `${fileName(data)}.xlsx`)}
          pdfName={`${fileName(range)}.pdf`}
          title={t('adminProfitLoss.title')}
          period={period(data ?? range)}
          compared={compared ? { period: period(compared.days), span: compared.span } : undefined}
        >
          {data && <ProfitLossReport data={data} compared={compared} paper />}
        </ReportActions>
      </header>

      <ReportDays
        id="profit-loss-days"
        label={t('adminProfitLoss.presetsLabel')}
        presets={presets}
        range={range}
        today={today}
        own={custom}
        onOwn={setCustom}
        onPick={goTo}
      />

      {data ? (
        <div className={cx(sales.body, report.isPlaceholderData && sales.refreshing)}>
          <ProfitLossReport
            data={data}
            compared={compared}
            onBasis={(counted) =>
              // The suggested way isn't kept in the address: each month then has its own.
              router.replace(
                profitLossPath(range, counted === data.food?.suggested ? undefined : counted),
                { scroll: false },
              )
            }
          />
        </div>
      ) : (
        <ReportMissing report={report} />
      )}
    </div>
  );
}
