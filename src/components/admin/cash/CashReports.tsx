'use client';

import { useState } from 'react';
import type { CashReport, CashSessionSummary } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useCashReport, useContent } from '@/api/hooks';
import { useSetCashLimit } from '@/api/mutations';
import { Button, Chip, Dialog, Icon, Select } from '@/components/ui';
import { DateInput } from '@/components/admin/DateInput';
import { useToast } from '@/context/ToastContext';
import { differenceKind } from '@/lib/cashRegister';
import { cx } from '@/lib/cx';
import { shiftDay } from '@/lib/dayRange';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CashDayEnd } from './CashDayEnd';
import { useCashExport, useCashPrint } from './CashPrint';
import { CheckChip, ResultChip } from './SessionRow';
import { useDrawerName } from './useDrawerName';
import styles from './CashRegister.module.css';

/** The longest report the server gives, and the default. */
const MAX_DAYS = 92;
const DEFAULT_DAYS = 30;

/** How big a difference can be before a session needs review: reviewers set it. */
function DifferenceLimit({ limit, onClose }: { limit: number; onClose: () => void }) {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useSetCashLimit();
  const [text, setText] = useState(String(limit));
  // Save was tried with the box empty: it says so.
  const [tried, setTried] = useState(false);
  const value = parseAmount(text);
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminCash.limit.title')}
      description={t('adminCash.limit.body')}
    >
      <div className={styles.form}>
        <AmountInput
          id="cash-limit-amount"
          label={t('adminCash.limit.label')}
          symbol={region.currency.symbol}
          value={text}
          onChange={setText}
          error={tried && value === null ? t('adminCash.errors.limit') : undefined}
          compact
        />
        <Button
          variant="secondary"
          disabled={value === limit}
          loading={save.isPending}
          onClick={() => {
            setTried(true);
            if (value === null) return;
            save.mutate(
              { branchId: branch.id, differenceLimit: value },
              {
                onSuccess: () => {
                  showToast(t('adminCash.limit.saved', { amount: money.format(value) }), {
                    tone: 'success',
                  });
                  onClose();
                },
                onError: (error) =>
                  showToast(failedMessage(t, error, t('adminCash.limit.failed')), {
                    tone: 'error',
                  }),
              },
            );
          }}
        >
          {t('adminCash.limit.save')}
        </Button>
      </div>
    </Dialog>
  );
}

/** Quick ranges, in days ending today. */
const QUICK_RANGES = [7, 30] as const;

const VIEWS = ['days', 'drawers'] as const;
type View = (typeof VIEWS)[number];

/** A drawer a manager still has to look at: off by more than allowed, not checked yet. */
const toCheck = (s: CashSessionSummary) => s.overLimit === true && !s.checked;

/** The days, newest first: each opens the day in full. */
function DaysTable({ days, onOpen }: { days: CashReport['days']; onOpen: (day: string) => void }) {
  const t = useContent('common');
  const { money, clock } = useAdminWorkspace();
  if (days.length === 0) return <p className={styles.card}>{t('adminCash.report.none')}</p>;
  return (
    <div className={cx(styles.reportTable, styles.daysCols)}>
      <div className={styles.reportHead} aria-hidden="true">
        <span>{t('adminCash.report.col.day')}</span>
        <span className={styles.num}>{t('adminCash.report.col.drawers')}</span>
        <span className={styles.num}>{t('adminCash.report.col.expected')}</span>
        <span className={styles.num}>{t('adminCash.report.col.counted')}</span>
        <span>{t('adminCash.report.col.result')}</span>
        <span>{t('adminCash.report.col.status')}</span>
        <span />
      </div>
      <ul className={styles.reportRows}>
        {days.map((d) => (
          <li key={d.day}>
            <button
              type="button"
              className={styles.reportRow}
              aria-label={t('adminCash.report.openDay', { day: clock.day(d.day) })}
              onClick={() => onOpen(d.day)}
            >
              <strong className={styles.cTitle}>{clock.day(d.day)}</strong>
              <span className={styles.cSub}>
                {[
                  t.plural('adminCash.report.drawers', d.sessions),
                  t('adminCash.report.countedLine', { amount: money.format(d.counted) }),
                ].join(' · ')}
              </span>
              <span className={cx(styles.wide, styles.num)}>{d.sessions}</span>
              <span className={cx(styles.wide, styles.num)}>{money.format(d.expected)}</span>
              <span className={cx(styles.wide, styles.num)}>{money.format(d.counted)}</span>
              <span className={styles.cResult}>
                <ResultChip difference={d.difference} />
              </span>
              <span className={styles.cStatus}>
                {d.needsReview > 0 ? (
                  <span className={cx(styles.chip, styles.short)}>
                    {t.plural('adminCash.day.needsReview', d.needsReview)}
                  </span>
                ) : (
                  <span className={cx(styles.chip, d.signedOff && styles.match)}>
                    {d.signedOff ? t('adminCash.report.signed') : t('adminCash.report.notSigned')}
                  </span>
                )}
              </span>
              <Icon name="chev" size="xs" className={styles.chevCell} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Every drawer closed in the dates, newest first (or only those to check, or one cashier's):
 * each opens in full.
 */
function DrawersTable({
  sessions,
  onlyToCheck,
  cashier,
  onOpen,
}: {
  sessions: readonly CashSessionSummary[];
  onlyToCheck: boolean;
  /** Only the drawers this person closed (null: everyone's). */
  cashier: string | null;
  onOpen: (id: string) => void;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const name = useDrawerName();
  const shown = sessions.filter(
    (s) => (!onlyToCheck || toCheck(s)) && (cashier === null || s.closedBy === cashier),
  );
  if (shown.length === 0) {
    return (
      <p className={styles.card}>
        {onlyToCheck ? t('adminCash.report.noneToCheck') : t('adminCash.report.none')}
      </p>
    );
  }
  return (
    <div className={cx(styles.reportTable, styles.drawersCols)}>
      <div className={styles.reportHead} aria-hidden="true">
        <span>{t('adminCash.report.col.day')}</span>
        <span>{t('adminCash.report.col.time')}</span>
        <span>{t('adminCash.report.col.closedBy')}</span>
        <span className={styles.num}>{t('adminCash.report.col.counted')}</span>
        <span>{t('adminCash.report.col.result')}</span>
        <span>{t('adminCash.report.col.status')}</span>
        <span />
      </div>
      <ul className={styles.reportRows}>
        {shown.map((s) => {
          const hours = name.hours(s);
          return (
            <li key={s.id}>
              <button
                type="button"
                className={styles.reportRow}
                aria-label={t('adminCash.history.view', { when: name.when(s) })}
                onClick={() => onOpen(s.id)}
              >
                <strong className={styles.cTitle}>{name.date(s)}</strong>
                <span className={styles.cSub}>
                  {[hours, s.closedBy, money.format(s.counted ?? 0)].filter(Boolean).join(' · ')}
                </span>
                <span className={styles.wide}>{hours}</span>
                <span className={styles.wide}>{s.closedBy ?? '–'}</span>
                <span className={cx(styles.wide, styles.num)}>{money.format(s.counted ?? 0)}</span>
                <span className={styles.cResult}>
                  <ResultChip difference={s.difference ?? 0} />
                </span>
                <span className={styles.cStatus}>
                  <CheckChip session={s} />
                </span>
                <Icon name="chev" size="xs" className={styles.chevCell} />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * History: the cash register as a report. One filter (From / To, Last 7 / Last 30 days), four
 * figures at a glance (total short, total extra, days with a difference, drawers to check: that
 * one opens the drawers to check), then one list at a time, all for the same days:
 * - Days: each day's drawers, should be, counted, result and sign-off; a day opens in full (its
 *   drawers, card and the other ways, Sign off), and back returns here.
 * - Drawers: every drawer closed in the dates; only those to check, or one cashier's (with their
 *   drawers, short, extra and net on one line); each opens its details (Mark as checked).
 * Excel (Summary, Days, Drawers, Cashiers) and Print for the dates; reviewers set the allowed
 * difference here.
 */
/** A From/To date: the small date box, or the Nepali month picker where the branch shows BS. */
function ReportDate({
  id,
  label,
  value,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  max: string;
  onChange: (day: string) => void;
}) {
  const { clock } = useAdminWorkspace();
  if (clock.calendar === 'bs')
    return (
      <DateInput
        id={id}
        label={label}
        className={styles.dateField}
        required
        value={value}
        max={max}
        onChange={(event) => event.target.value && onChange(event.target.value)}
      />
    );
  return (
    <label className={styles.dateField}>
      <span className={styles.label}>{label}</span>
      <input
        type="date"
        className={styles.dateInput}
        value={value}
        max={max}
        onChange={(event) => event.target.value && onChange(event.target.value)}
      />
    </label>
  );
}

export function CashReports({
  today,
  limit,
  onOpenSession,
}: {
  today: string;
  limit: number;
  onOpenSession: (id: string) => void;
}) {
  const t = useContent('common');
  const { branch, money, can } = useAdminWorkspace();
  const [from, setFrom] = useState(shiftDay(today, -(DEFAULT_DAYS - 1)));
  const [to, setTo] = useState(today);
  const [day, setDay] = useState<string | null>(null);
  const [view, setView] = useState<View>('days');
  const [onlyToCheck, setOnlyToCheck] = useState(false);
  const [cashier, setCashier] = useState<string | null>(null);
  const valid = from <= to && to <= today && from >= shiftDay(to, -(MAX_DAYS - 1));
  const report = useCashReport(branch.id, valid ? { from, to } : { from: to, to }).data;
  const [settings, setSettings] = useState(false);
  const print = useCashPrint();
  const exportReport = useCashExport();

  if (day) {
    return <CashDayEnd day={day} onOpenSession={onOpenSession} onBack={() => setDay(null)} />;
  }

  const sessions = report?.sessions ?? [];
  const checkCount = sessions.filter(toCheck).length;
  const totalShort = report?.staff.reduce((sum, s) => sum + s.short, 0) ?? 0;
  const totalOver = report?.staff.reduce((sum, s) => sum + s.over, 0) ?? 0;
  const counts: Record<View, number | undefined> = {
    days: report?.days.length,
    drawers: report ? sessions.length : undefined,
  };
  // The cashier picked, if they closed a drawer in these dates.
  const person = report?.staff.find((s) => s.name === cashier);

  return (
    <div className={styles.form}>
      <div className={styles.reportTop}>
        <div className={styles.rangeRow}>
          <ReportDate
            id="cash-report-from"
            label={t('adminCash.report.from')}
            value={from}
            max={to}
            onChange={setFrom}
          />
          <ReportDate
            id="cash-report-to"
            label={t('adminCash.report.to')}
            value={to}
            max={today}
            onChange={setTo}
          />
          <div className={styles.dayQuick}>
            {QUICK_RANGES.map((n) => (
              <Chip
                key={n}
                pressed={to === today && from === shiftDay(today, -(n - 1))}
                onClick={() => {
                  setTo(today);
                  setFrom(shiftDay(today, -(n - 1)));
                }}
              >
                {t('adminCash.report.lastDays', { count: n })}
              </Chip>
            ))}
          </div>
        </div>
        <div className={styles.cardActions}>
          <Button
            size="sm"
            variant="secondary"
            iconStart="list"
            disabled={!report}
            onClick={() => report && exportReport(report)}
          >
            {t('adminCash.print.excel')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            iconStart="printer"
            disabled={!report}
            onClick={() => report && print.report(report)}
          >
            {t('adminCash.print.action')}
          </Button>
          {can('cash.review') && (
            <Button
              size="sm"
              variant="secondary"
              iconStart="sliders"
              onClick={() => setSettings(true)}
            >
              {t('adminCash.report.settings')}
            </Button>
          )}
        </div>
      </div>
      {!valid && <p className={styles.muted}>{t('adminCash.report.range')}</p>}

      {report && (
        <div className={styles.kpis}>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>{t('adminCash.report.kpiShort')}</span>
            <span className={cx(styles.kpiValue, totalShort > 0 && styles.shortText)}>
              {money.format(totalShort)}
            </span>
          </div>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>{t('adminCash.report.kpiOver')}</span>
            <span className={cx(styles.kpiValue, totalOver > 0 && styles.overText)}>
              {money.format(totalOver)}
            </span>
          </div>
          <div className={styles.kpi}>
            <span className={styles.kpiLabel}>{t('adminCash.report.kpiDays')}</span>
            <span className={styles.kpiValue}>
              {report.days.filter((d) => d.difference !== 0).length}
            </span>
          </div>
          <button
            type="button"
            className={cx(styles.kpi, styles.kpiButton)}
            disabled={checkCount === 0}
            onClick={() => {
              setView('drawers');
              setOnlyToCheck(true);
            }}
          >
            <span className={styles.kpiLabel}>{t('adminCash.report.kpiReview')}</span>
            <span className={cx(styles.kpiValue, checkCount > 0 && styles.shortText)}>
              {checkCount}
            </span>
            {checkCount > 0 && (
              <span className={styles.kpiLink}>
                {t('adminCash.report.seeThem')}
                <Icon name="chev" size="xs" />
              </span>
            )}
          </button>
        </div>
      )}

      <div className={styles.viewBar}>
        <div
          className={styles.segmented}
          role="radiogroup"
          aria-label={t('adminCash.report.viewLabel')}
        >
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              className={styles.segment}
              onClick={() => setView(v)}
            >
              {t(`adminCash.report.views.${v}`)}
              {counts[v] !== undefined && <span className={styles.segmentCount}>{counts[v]}</span>}
            </button>
          ))}
        </div>
        {view === 'drawers' && (
          <div className={styles.viewFilters}>
            {report && report.staff.length > 0 && (
              <div className={styles.cashierPick}>
                <Select
                  id="cash-history-cashier"
                  label={t('adminCash.report.cashier')}
                  hideLabel
                  value={person ? person.name : ''}
                  onChange={(event) => setCashier(event.target.value || null)}
                >
                  <option value="">{t('adminCash.report.allCashiers')}</option>
                  {report.staff.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <Chip pressed={onlyToCheck} onClick={() => setOnlyToCheck(!onlyToCheck)}>
              {t('adminCash.report.onlyToCheck', { count: checkCount })}
            </Chip>
          </div>
        )}
      </div>

      {view === 'drawers' && person && (
        <p className={styles.cashierLine} role="status">
          <strong>{person.name}</strong>
          <span>{t.plural('adminCash.report.drawers', person.sessions)}</span>
          <span className={person.short > 0 ? styles.shortText : undefined}>
            {t('adminCash.close.short', { amount: money.format(person.short) })}
          </span>
          <span className={person.over > 0 ? styles.overText : undefined}>
            {t('adminCash.close.over', { amount: money.format(person.over) })}
          </span>
          <strong
            className={
              { short: styles.shortText, over: styles.overText, match: undefined }[
                differenceKind(person.over - person.short)
              ]
            }
          >
            {t('adminCash.report.netLine', { amount: money.format(person.over - person.short) })}
          </strong>
        </p>
      )}

      {!report ? (
        <p className={styles.muted} aria-busy="true">
          {t('adminCash.loading')}
        </p>
      ) : view === 'days' ? (
        <DaysTable days={report.days} onOpen={setDay} />
      ) : (
        <DrawersTable
          sessions={sessions}
          onlyToCheck={onlyToCheck}
          cashier={person ? person.name : null}
          onOpen={onOpenSession}
        />
      )}

      {settings && <DifferenceLimit limit={limit} onClose={() => setSettings(false)} />}
      {print.sheet}
    </div>
  );
}
