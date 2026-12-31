'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { useAdminBranches, useContent, useSalesByBranch, useSalesReport } from '@/api/hooks';
import { Chip, EmptyState, Icon } from '@/components/ui';
import { useQueryParam } from '@/hooks/useQueryParam';
import { salesPath } from '@/lib/adminNav';
import { selectAdminBranch } from '@/lib/adminAuth';
import { hasFeature } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import { dayCount, type DayRange } from '@/lib/dayRange';
import { clockTime, rangeText } from '@/lib/salesReport';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlanRefusal } from '../shell/PlanLimit';
import { BranchComparison } from './BranchComparison';
import styles from './Sales.module.css';
import { useSalesExport } from './useSalesExport';
import { useSpanBefore } from './useSpanBefore';
import {
  ReportActions,
  ReportDays,
  ReportMissing,
  ReportPeriod,
  ReportPeriods,
  useReportDays,
} from './ReportPageParts';
import { Report, ReportSkeleton } from './ReportSections';

/**
 * Sales (`reports.view`): the manager's report for the days picked — the headline numbers against
 * the span before, sales day by day (weeks or months for a long span), the busiest hours, and the
 * split by order type and by payment method; with the advanced report also each staff member's
 * work, the busiest weekday × hour, cancellations in detail and (with Inventory) profit per dish.
 * The days live in the address, so a report can be bookmarked or shared; a preset is one tap.
 */
export function SalesReportPage() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock, filePrefix } = useAdminWorkspace();
  const { amount } = usePaymentText();
  const exportReport = useSalesExport();
  const before = useSpanBefore();
  const { today, range, presets } = useReportDays();
  const [custom, setCustom] = useState(false);
  /** The "What is Compared with?" note, open or not. */
  const [aboutCompare, setAboutCompare] = useState(false);
  // Esc closes it, wherever the focus is.
  useEffect(() => {
    if (!aboutCompare) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setAboutCompare(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [aboutCompare]);
  // Every branch side by side: for staff who see reports at more than one.
  const viewParam = useQueryParam('view');
  const reportBranches = (useAdminBranches().data ?? []).filter((b) =>
    b.permissions?.includes('reports.view'),
  );
  // The advanced sales report: every branch side by side, export, PDF and print.
  const advanced = hasFeature(branch, 'salesAdvanced');
  const canCompare = advanced && reportBranches.length > 1;
  const view = canCompare && viewParam === 'branches' ? 'branches' : 'branch';
  const refusal = usePlanRefusal();
  const report = useSalesReport(isBackendEnabled() ? branch.id : undefined, range);
  const compare = useSalesByBranch(
    isBackendEnabled() && view === 'branches' ? branch.id : undefined,
    range,
  );
  const goTo = (next: DayRange, nextView: 'branch' | 'branches' = view) =>
    router.replace(salesPath(next, nextView), { scroll: false });

  // On screen, in its print and its Excel file, in the branch's calendar.
  const period = (r: DayRange) => rangeText(r.from, r.to, clock.calendar);
  const days = dayCount(range);
  const data = report.data;
  const upTo = data?.previous.upTo;
  /** What the figures are compared with, in words: "the previous 30 days". */
  const span = before.previous(days, upTo);
  // On paper as on screen, with nothing to tap.
  const paper =
    data &&
    (view === 'branches' && compare.data ? (
      <BranchComparison data={compare.data} currentId={branch.id} onOpen={() => {}} />
    ) : (
      <Report data={data} onPick={() => {}} amount={amount} />
    ));

  if (!isBackendEnabled()) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>{t('adminSales.title')}</h1>
        <EmptyState icon="chart" tone="neutral" title={t('adminSales.needsServer.title')}>
          {t('adminSales.needsServer.body')}
        </EmptyState>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>{t('adminSales.title')}</h1>
          <p className={styles.branchLine}>{branch.name}</p>
          <ReportPeriods>
            <ReportPeriod kind="showing">
              <strong>{period(range)}</strong>
              <span>{t.plural('adminSales.periods.days', days)}</span>
            </ReportPeriod>
            {data && (
              <ReportPeriod
                kind="compared"
                about={
                  <button
                    type="button"
                    className={styles.infoButton}
                    aria-expanded={aboutCompare}
                    aria-controls="sales-compare-about"
                    aria-label={t('adminSales.periods.about.button')}
                    onClick={() => setAboutCompare((open) => !open)}
                  >
                    <Icon name="info" size="xs" />
                  </button>
                }
              >
                <strong>{period(data.previous)}</strong>
                <span>{before.justBefore(days, upTo)}</span>
              </ReportPeriod>
            )}
          </ReportPeriods>
          {data && aboutCompare && (
            <div id="sales-compare-about" className={styles.about} role="note">
              <p>
                {t('adminSales.periods.about.showing', {
                  period: period(range),
                })}
              </p>
              <p>
                {t('adminSales.periods.about.compared', {
                  period: period(data.previous),
                  span: before.justBefore(days),
                })}
              </p>
              {upTo && <p>{t('adminSales.periods.about.upTo', { time: clockTime(upTo) })}</p>}
              <p className={styles.aboutExample}>
                {t('adminSales.periods.about.example', {
                  now: amount(data.totals.netSales),
                  before: amount(data.before.netSales),
                })}
              </p>
              <button
                type="button"
                className={styles.aboutClose}
                onClick={() => setAboutCompare(false)}
              >
                {t('adminSales.periods.about.close')}
              </button>
            </div>
          )}
        </div>
        {advanced && (
          <ReportActions
            ready={!!data}
            onExport={() =>
              data &&
              exportReport(
                data,
                {
                  period: period(range),
                  compared: `${period(data.previous)} (${span})`,
                },
                view === 'branches' ? compare.data?.branches : undefined,
              )
            }
            pdfName={t('adminSales.pdf.file', {
              branch: filePrefix,
              from: range.from,
              to: range.to,
            })}
            title={t('adminSales.print.title')}
            period={period(range)}
            compared={data && { period: period(data.previous), span }}
          >
            {paper}
          </ReportActions>
        )}
      </header>

      {canCompare && (
        <div className={styles.views} role="group" aria-label={t('adminSales.view.label')}>
          {(['branch', 'branches'] as const).map((v) => (
            <Chip key={v} pressed={view === v} onClick={() => goTo(range, v)}>
              {t(`adminSales.view.${v}`)}
            </Chip>
          ))}
        </div>
      )}

      <ReportDays
        id="sales-days"
        label={t('adminSales.presets.label')}
        presets={presets}
        range={range}
        today={today}
        own={custom}
        onOwn={setCustom}
        ownIfNone
        onPick={goTo}
      />

      {view === 'branches' ? (
        compare.data ? (
          <div className={cx(styles.body, compare.isPlaceholderData && styles.refreshing)}>
            <BranchComparison
              data={compare.data}
              currentId={branch.id}
              onOpen={(id) => {
                selectAdminBranch(id);
                goTo(range, 'branch');
              }}
            />
          </div>
        ) : compare.isError ? (
          <EmptyState
            icon="alert"
            tone="err"
            title={refusal(compare.error) ?? t('adminSales.branches.failed')}
          />
        ) : (
          <ReportSkeleton />
        )
      ) : data ? (
        <div className={cx(styles.body, report.isPlaceholderData && styles.refreshing)}>
          <Report data={data} onPick={goTo} amount={amount} />
        </div>
      ) : (
        <ReportMissing report={report} />
      )}
    </div>
  );
}
