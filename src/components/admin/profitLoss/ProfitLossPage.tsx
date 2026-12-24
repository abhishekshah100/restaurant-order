'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { isBackendEnabled } from '@/api/backend';
import { useContent, useProfitLoss } from '@/api/hooks';
import { Button, Chip, EmptyState, Icon, IconButton } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { usePrintWhile } from '@/hooks/usePrintWhile';
import { useQueryParam } from '@/hooks/useQueryParam';
import { profitLossPath } from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { dayCount, firstDay, parseDayRange, withPlanHistory, type DayRange } from '@/lib/dayRange';
import { monthSteps, monthsBefore, periodName, wholeMonths } from '@/lib/profitLoss';
import { SALES_LIMITS, presetOf, salesPresets } from '@/lib/salesReport';
import { DateRangeFilter } from '../DateRangeFilter';
import { ReportSkeleton } from '../sales/ReportSections';
import sales from '../sales/Sales.module.css';
import { useSalesPdf } from '../sales/useSalesPdf';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlanRefusal } from '../shell/PlanLimit';
import styles from './ProfitLoss.module.css';
import { ProfitLossReport, type Compared } from './ProfitLossReport';
import { useProfitLossExport } from './useProfitLossExport';

/** Set on <html> while the report prints: everything else on the page is hidden (as Sales). */
const PRINTING = 'printing-sales';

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
  const { branch, clock, brand, filePrefix } = useAdminWorkspace();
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
  const fromParam = useQueryParam('from');
  const toParam = useQueryParam('to');
  const foodParam = useQueryParam('food');
  const food = BASES.find((basis) => basis === foodParam);
  const range: DayRange =
    fromParam || toParam
      ? parseDayRange(fromParam, toParam, today, SALES_LIMITS)
      : (presets[0]?.range ?? { from: first, to: today });
  const preset = presetOf(presets, range);
  const [custom, setCustom] = useState(false);
  const goTo = (next: DayRange, counted = food) =>
    router.replace(profitLossPath(next, counted), { scroll: false });

  const refusal = usePlanRefusal();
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
  const pdf = useSalesPdf();
  const [pdfSheet, setPdfSheet] = useState(false);
  const pdfRef = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  usePrintWhile(printing, PRINTING, () => setPrinting(false), 300);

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
  // What's printed or made a PDF: who and when, then the report in one column.
  const sheetHead = data && (
    <header className={sales.printHead}>
      <div>
        <p className={sales.printBrand}>{brand}</p>
        <h1 className={sales.printTitle}>{t('adminProfitLoss.title')}</h1>
        <p className={sales.subtitle}>
          {t('adminSales.print.page', { branch: branch.name, period: period(data) })}
        </p>
        {compared && (
          <p className={sales.compared}>
            {t('adminSales.compared', { period: period(compared.days), span: compared.span })}
          </p>
        )}
      </div>
      <p className={sales.compared}>
        {t('adminSales.print.generated', { time: clock.dateTime(new Date()) })}
      </p>
    </header>
  );
  const sheetBody = data && <ProfitLossReport data={data} compared={compared} paper />;

  return (
    <div className={sales.page}>
      <header className={sales.head}>
        <div className={sales.titleBlock}>
          <h1 className={sales.title}>{t('adminProfitLoss.title')}</h1>
          <p className={sales.branchLine}>{branch.name}</p>
          <dl className={sales.periods} aria-label={t('adminSales.periods.label')}>
            <div className={cx(sales.period, sales.periodNow)}>
              <dt>
                <Icon name="calendar" size="xs" />
                {t('adminSales.periods.showing')}
              </dt>
              <dd>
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
              </dd>
            </div>
            {pickedBefore && !failed && (
              <div className={sales.period}>
                <dt>
                  <Icon name="history" size="xs" />
                  {t('adminSales.periods.compared')}
                </dt>
                <dd>
                  <div className={styles.days}>
                    <strong>{period(pickedBefore)}</strong>
                    <span>{t.plural('adminProfitLoss.periods.before', picked)}</span>
                  </div>
                </dd>
              </div>
            )}
          </dl>
          {alone && <p className={sales.compared}>{alone}</p>}
        </div>
        <div className={sales.actions}>
          <Button
            variant="secondary"
            size="sm"
            iconStart="list"
            disabled={!ready}
            aria-label={t('adminSales.actions.exportLabel')}
            onClick={() => data && exportReport(data, compared, `${fileName(data)}.xlsx`)}
          >
            {t('adminSales.actions.export')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            iconStart="receipt"
            disabled={!ready}
            loading={pdf.drawing}
            aria-label={t('adminSales.actions.pdfLabel')}
            onClick={() =>
              void pdf
                .download(
                  () => {
                    flushSync(() => setPdfSheet(true));
                    return pdfRef.current;
                  },
                  `${fileName(range)}.pdf`,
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
            disabled={!ready}
            aria-label={t('adminSales.actions.printLabel')}
            onClick={() => setPrinting(true)}
          >
            {t('adminSales.actions.print')}
          </Button>
        </div>
      </header>

      <div className={sales.filters}>
        <div className={sales.presets} role="group" aria-label={t('adminProfitLoss.presetsLabel')}>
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
          <Chip pressed={custom} onClick={() => setCustom((open) => !open)}>
            {t('adminSales.presets.custom')}
          </Chip>
        </div>
        {custom && (
          <DateRangeFilter
            id="profit-loss-days"
            planHistory
            range={range}
            today={today}
            limits={SALES_LIMITS}
            onChange={goTo}
          />
        )}
      </div>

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
        createPortal(
          <article className={sales.printSheet} data-print-sheet="">
            {sheetHead}
            {sheetBody}
          </article>,
          document.body,
        )}

      {/* The PDF: the same sheet, drawn off-screen at A4 width while it's being made. */}
      {pdfSheet &&
        createPortal(
          <div ref={pdfRef} className={sales.pdfSheet} aria-hidden="true">
            {sheetHead}
            <div data-pdf-body="">{sheetBody}</div>
          </div>,
          document.body,
        )}
    </div>
  );
}
