'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { isBackendEnabled } from '@/api/backend';
import { useAdminBranches, useContent, useSalesByBranch, useSalesReport } from '@/api/hooks';
import { Button, Chip, EmptyState, Icon } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { usePrintWhile } from '@/hooks/usePrintWhile';
import { useQueryParam } from '@/hooks/useQueryParam';
import { salesPath } from '@/lib/adminNav';
import { selectAdminBranch } from '@/lib/adminAuth';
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
import { SALES_LIMITS, clockTime, presetOf, rangeText, salesPresets } from '@/lib/salesReport';
import { DateRangeFilter } from '../DateRangeFilter';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlanRefusal } from '../shell/PlanLimit';
import { BranchComparison } from './BranchComparison';
import styles from './Sales.module.css';
import { useSalesExport } from './useSalesExport';
import { useSalesPdf } from './useSalesPdf';
import { useSpanBefore } from './useSpanBefore';
import { Report, ReportSkeleton } from './ReportSections';

/** Set on <html> while the report prints: everything else on the page is hidden. */
const PRINTING = 'printing-sales';

const DEFAULT_DAYS = 7;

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
  const { branch, clock, brand, filePrefix } = useAdminWorkspace();
  const { amount } = usePaymentText();
  const exportReport = useSalesExport();
  const pdf = useSalesPdf();
  const before = useSpanBefore();
  const [pdfSheet, setPdfSheet] = useState(false);
  const pdfRef = useRef<HTMLDivElement>(null);
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const fromParam = useQueryParam('from');
  const toParam = useQueryParam('to');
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
  const [printing, setPrinting] = useState(false);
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

  // Printing: the print sheet renders, the browser's dialog opens, then the sheet goes away.
  usePrintWhile(printing, PRINTING, () => setPrinting(false), 300);

  // On screen, in its print and its Excel file, in the branch's calendar.
  const period = (r: DayRange) => rangeText(r.from, r.to, clock.calendar);
  const days = dayCount(range);
  const data = report.data;
  const upTo = data?.previous.upTo;
  /** What the figures are compared with, in words: "the previous 30 days". */
  const span = before.previous(days, upTo);
  // What a printed or PDF report shows: who and when, then the report (or the branches).
  const sheetHead = data && (
    <header className={styles.printHead}>
      <div>
        <p className={styles.printBrand}>{brand}</p>
        <h1 className={styles.printTitle}>{t('adminSales.print.title')}</h1>
        <p className={styles.subtitle}>
          {t('adminSales.print.page', { branch: branch.name, period: period(range) })}
        </p>
        <p className={styles.compared}>
          {t('adminSales.compared', { period: period(data.previous), span })}
        </p>
      </div>
      <p className={styles.compared}>
        {t('adminSales.print.generated', { time: clock.dateTime(new Date()) })}
      </p>
    </header>
  );
  const sheetBody =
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
          {/* The days shown, then the days they're compared with, each said in full. */}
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
            {data && (
              <div className={styles.period}>
                <dt>
                  <Icon name="history" size="xs" />
                  {t('adminSales.periods.compared')}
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
                </dt>
                <dd>
                  <strong>{period(data.previous)}</strong>
                  <span>{before.justBefore(days, upTo)}</span>
                </dd>
              </div>
            )}
          </dl>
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
          <div className={styles.actions}>
            <Button
              variant="secondary"
              size="sm"
              iconStart="list"
              disabled={!data}
              aria-label={t('adminSales.actions.exportLabel')}
              onClick={() =>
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
            >
              {t('adminSales.actions.export')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              iconStart="receipt"
              disabled={!data}
              loading={pdf.drawing}
              aria-label={t('adminSales.actions.pdfLabel')}
              onClick={() =>
                void pdf
                  .download(
                    () => {
                      flushSync(() => setPdfSheet(true));
                      return pdfRef.current;
                    },
                    t('adminSales.pdf.file', {
                      branch: filePrefix,
                      from: range.from,
                      to: range.to,
                    }),
                  )
                  .finally(() => setPdfSheet(false))
              }
            >
              {t('adminSales.actions.pdf')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              iconStart="printer"
              disabled={!data}
              aria-label={t('adminSales.actions.printLabel')}
              onClick={() => setPrinting(true)}
            >
              {t('adminSales.actions.print')}
            </Button>
          </div>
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

      <div className={styles.filters}>
        <div className={styles.presets} role="group" aria-label={t('adminSales.presets.label')}>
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
            id="sales-days"
            planHistory
            range={range}
            today={today}
            limits={SALES_LIMITS}
            onChange={goTo}
          />
        )}
      </div>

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
      ) : report.isError && refusal(report.error) ? (
        // Further back than the package's report history: say so, not "try again".
        <EmptyState icon="lock" tone="brand" title={refusal(report.error)} />
      ) : report.isError ? (
        <EmptyState
          icon="alert"
          tone="err"
          title={t('adminSales.failed.title')}
          actions={
            <Button variant="secondary" iconStart="refresh" onClick={() => void report.refetch()}>
              {t('adminSales.failed.retry')}
            </Button>
          }
        >
          {t('adminSales.failed.body')}
        </EmptyState>
      ) : (
        <ReportSkeleton />
      )}

      {printing &&
        data &&
        createPortal(
          <article className={styles.printSheet} data-print-sheet="">
            {sheetHead}
            {sheetBody}
          </article>,
          document.body,
        )}

      {/* The PDF: the same sheet, drawn off-screen at A4 width while it's being made. */}
      {pdfSheet &&
        data &&
        createPortal(
          <div ref={pdfRef} className={styles.pdfSheet} aria-hidden="true">
            {sheetHead}
            <div data-pdf-body="">{sheetBody}</div>
          </div>,
          document.body,
        )}
    </div>
  );
}
