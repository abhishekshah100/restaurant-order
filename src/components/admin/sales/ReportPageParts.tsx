'use client';

import { useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useContent } from '@/api/hooks';
import { Button, Chip, EmptyState, Icon } from '@/components/ui';
import { useAddressDays } from '@/hooks/useAddressDays';
import { useNow } from '@/hooks/useNow';
import { usePrintWhile } from '@/hooks/usePrintWhile';
import { cx } from '@/lib/cx';
import { firstDay, lastDays, withPlanHistory, type DayRange } from '@/lib/dayRange';
import { SALES_LIMITS, presetOf, salesPresets, type SalesPreset } from '@/lib/salesReport';
import { DateRangeFilter } from '../DateRangeFilter';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlanRefusal } from '../shell/PlanLimit';
import { ReportSkeleton } from './ReportSections';
import styles from './Sales.module.css';
import { useSalesPdf } from './useSalesPdf';

/*
 * What the reports share around their figures (Sales, the Kitchen report, Profit & loss): the
 * days and their quick spans, the days compared with, what stands in for a report that isn't
 * there, and its way to paper.
 */

/** Set on <html> while a report prints: everything else on the page is hidden. */
const PRINTING = 'printing-sales';

const DEFAULT_DAYS = 7;

/** The days in the address (the last week without), and the quick spans the package reaches. */
export function useReportDays() {
  const { branch, clock } = useAdminWorkspace();
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const range = useAddressDays(today, SALES_LIMITS) ?? lastDays(today, DEFAULT_DAYS);
  const planDays = branch.plan?.limits.reportDays ?? null;
  const planFirst =
    planDays === null ? null : firstDay(today, withPlanHistory(undefined, planDays));
  const presets = salesPresets(today, branch.fiscalYears, clock.calendar).filter(
    (p) => planFirst === null || p.range.from >= planFirst,
  );
  return { today, range, presets };
}

/** The quick spans, and From and To behind Pick dates. */
export function ReportDays({
  id,
  label,
  presets,
  range,
  today,
  own,
  onOwn,
  ownIfNone = false,
  onPick,
}: {
  /** Prefix for the From and To boxes. */
  id: string;
  label: string;
  presets: readonly SalesPreset[];
  range: DayRange;
  today: string;
  /** Pick dates is open. */
  own: boolean;
  onOwn: (open: boolean) => void;
  /** Keep it open for days that are none of the quick spans. */
  ownIfNone?: boolean;
  onPick: (range: DayRange) => void;
}) {
  const t = useContent('common');
  const preset = presetOf(presets, range);
  const open = own || (ownIfNone && !preset);
  return (
    <div className={styles.filters}>
      <div className={styles.presets} role="group" aria-label={label}>
        {presets.map((p) => (
          <Chip
            key={p.key}
            pressed={!own && preset?.key === p.key}
            onClick={() => {
              onOwn(false);
              onPick(p.range);
            }}
          >
            {t(`adminSales.presets.${p.key}`, { label: p.label ?? '' })}
          </Chip>
        ))}
        <Chip pressed={open} onClick={() => onOwn(!own)}>
          {t('adminSales.presets.custom')}
        </Chip>
      </div>
      {open && (
        <DateRangeFilter
          id={id}
          planHistory
          range={range}
          today={today}
          limits={SALES_LIMITS}
          onChange={onPick}
        />
      )}
    </div>
  );
}

/** The days shown, then the days they're compared with, each said in full. */
export function ReportPeriods({ children }: { children: ReactNode }) {
  const t = useContent('common');
  return (
    <dl className={styles.periods} aria-label={t('adminSales.periods.label')}>
      {children}
    </dl>
  );
}

export function ReportPeriod({
  kind,
  about,
  children,
}: {
  kind: 'showing' | 'compared';
  /** A button beside the label. */
  about?: ReactNode;
  children: ReactNode;
}) {
  const t = useContent('common');
  const showing = kind === 'showing';
  return (
    <div className={cx(styles.period, showing && styles.periodNow)}>
      <dt>
        <Icon name={showing ? 'calendar' : 'history'} size="xs" />
        {t(`adminSales.periods.${kind}`)}
        {about}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

/** In a report's place: it's further back than the package shows, it failed, or it's loading. */
export function ReportMissing({
  report,
  action,
}: {
  report: { isError: boolean; error: unknown; refetch: () => unknown };
  /** What to offer after a failure, instead of trying again. */
  action?: ReactNode;
}) {
  const t = useContent('common');
  const refusal = usePlanRefusal();
  if (!report.isError) return <ReportSkeleton />;
  // Further back than the package's report history: say so, not "try again".
  const refused = refusal(report.error);
  if (refused) return <EmptyState icon="lock" tone="brand" title={refused} />;
  return (
    <EmptyState
      icon="alert"
      tone="err"
      title={t('adminSales.failed.title')}
      actions={
        action ?? (
          <Button variant="secondary" iconStart="refresh" onClick={() => void report.refetch()}>
            {t('adminSales.failed.retry')}
          </Button>
        )
      }
    >
      {t('adminSales.failed.body')}
    </EmptyState>
  );
}

/**
 * Excel, PDF and Print. On paper: who and when, then `children` (the report). The sheet is drawn
 * only while it prints, or off-screen at A4 width while the PDF is being made.
 */
export function ReportActions({
  ready,
  onExport,
  pdfName,
  title,
  period,
  compared,
  children,
}: {
  ready: boolean;
  onExport: () => void;
  pdfName: string;
  title: string;
  /** The days, in words. */
  period: string;
  /** What they're compared with, in words, if anything. */
  compared?: { period: string; span: string };
  children: ReactNode;
}) {
  const t = useContent('common');
  const { branch, brand, clock } = useAdminWorkspace();
  const pdf = useSalesPdf();
  const [pdfSheet, setPdfSheet] = useState(false);
  const pdfRef = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  usePrintWhile(printing, PRINTING, () => setPrinting(false), 300);

  const head = (
    <header className={styles.printHead}>
      <div>
        <p className={styles.printBrand}>{brand}</p>
        <h1 className={styles.printTitle}>{title}</h1>
        <p className={styles.subtitle}>
          {t('adminSales.print.page', { branch: branch.name, period })}
        </p>
        {compared && <p className={styles.compared}>{t('adminSales.compared', compared)}</p>}
      </div>
      <p className={styles.compared}>
        {t('adminSales.print.generated', { time: clock.dateTime(new Date()) })}
      </p>
    </header>
  );

  return (
    <div className={styles.actions}>
      <Button
        variant="secondary"
        size="sm"
        iconStart="list"
        disabled={!ready}
        aria-label={t('adminSales.actions.exportLabel')}
        onClick={onExport}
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
            .download(() => {
              flushSync(() => setPdfSheet(true));
              return pdfRef.current;
            }, pdfName)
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

      {printing &&
        createPortal(
          <article className={styles.printSheet} data-print-sheet="">
            {head}
            {children}
          </article>,
          document.body,
        )}
      {pdfSheet &&
        createPortal(
          <div ref={pdfRef} className={styles.pdfSheet} aria-hidden="true">
            {head}
            <div data-pdf-body="">{children}</div>
          </div>,
          document.body,
        )}
    </div>
  );
}
