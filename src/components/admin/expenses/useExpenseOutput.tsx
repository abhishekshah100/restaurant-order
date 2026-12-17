'use client';

import { useState } from 'react';
import type { Expense, ExpensesFilter, ExpensesResponse } from '@/api/contracts';
import { api } from '@/api/endpoints';
import { useContent } from '@/api/hooks';
import { useToast } from '@/context/ToastContext';
import { useAdminName, useAdminToken } from '@/hooks/useAdminSession';
import { fileDay } from '@/lib/clock';
import { downloadXlsx, toXlsxBook, type Cell } from '@/lib/xlsx';
import { PrintHead } from '../payments/PaymentDocs';
import { usePaymentPrint } from '../payments/PaymentPrint';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useExpenseText } from './useExpenseText';
import print from '../payments/PaymentPrint.module.css';

/*
 * The expenses on paper and in Excel, for the days and filters on the page. Paper has what's on
 * screen (the totals are always whole); Excel reads every expense.
 */

/** As many as the server gives at once. */
const ALL = 5000;

/** The printed sheet: the totals, by category and way, then each expense. */
function ExpensesDoc({
  data,
  shown,
  cut,
  period,
}: {
  data: ExpensesResponse;
  shown: readonly Expense[];
  /** There are more than the page read. */
  cut: boolean;
  period: string;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const name = useAdminName();
  const text = useExpenseText();
  const sums = (title: string, rows: { key: string; label: string; amount: number }[]) =>
    rows.length > 0 && (
      <>
        <h2 className={print.section}>{title}</h2>
        <table className={print.table}>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.label}</td>
                <td className={print.num}>{text.amount(r.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  return (
    <article className={print.report}>
      <PrintHead title={t('adminExpenses.report.title')} />
      <p className={print.muted}>
        {t('adminPayments.report.branch', { branch: branch.shortName, date: period })}
      </p>
      <p className={print.muted}>
        {t('adminPayments.report.printed', {
          time: clock.dateTime(new Date()),
          name: name ?? '',
        })}
      </p>
      <dl className={print.grid}>
        <div>
          <dt>{t('adminExpenses.total')}</dt>
          <dd>{text.amount(data.total.amount)}</dd>
        </div>
        <div>
          <dt>{t('adminExpenses.list.title')}</dt>
          <dd>{data.total.count}</dd>
        </div>
        {data.total.tax > 0 && (
          <div>
            <dt>{t('adminExpenses.report.columns.tax')}</dt>
            <dd>{text.amount(data.total.tax)}</dd>
          </div>
        )}
      </dl>
      {sums(
        t('adminExpenses.byCategory'),
        data.byCategory.map((c) => ({ key: c.id, label: c.name, amount: c.amount })),
      )}
      {sums(
        t('adminExpenses.byMethod'),
        data.byMethod.map((m) => ({
          key: m.method,
          label: text.method(m.method),
          amount: m.amount,
        })),
      )}
      <h2 className={print.section}>{t('adminExpenses.report.list')}</h2>
      <p className={print.muted}>
        {t('adminExpenses.report.cancelledNote')}
        {cut && ` ${t('adminExpenses.report.cut', { shown: shown.length })}`}
      </p>
      <table className={print.table}>
        <thead>
          <tr>
            <th>{t('adminExpenses.report.columns.day')}</th>
            <th>{t('adminExpenses.report.columns.category')}</th>
            <th>{t('adminExpenses.report.columns.paidTo')}</th>
            <th>{t('adminExpenses.report.columns.method')}</th>
            <th>{t('adminExpenses.report.columns.bill')}</th>
            <th className={print.num}>{t('adminExpenses.report.columns.amount')}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((e) => (
            <tr key={e.id}>
              <td>{clock.day(e.day)}</td>
              <td>{e.category.name}</td>
              <td>{e.paidTo ?? ''}</td>
              <td>{text.method(e.method)}</td>
              <td>{e.billNumber ?? ''}</td>
              <td className={print.num}>{text.amount(e.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/**
 * `print(…)` opens the print dialog with the expenses on screen; `excel(filter)` reads them all
 * and downloads a workbook (Summary, Expenses, Cancelled). Render `sheet` once on the page.
 */
export function useExpenseOutput() {
  const t = useContent('common');
  const token = useAdminToken();
  const { branch, clock, filePrefix } = useAdminWorkspace();
  const { showToast } = useToast();
  const text = useExpenseText();
  const printer = usePaymentPrint();
  const [busy, setBusy] = useState(false);
  const fileName = (range: Pick<ExpensesFilter, 'from' | 'to'>) =>
    t('adminExpenses.report.file', { branch: filePrefix, from: range.from, to: range.to });

  /** Every expense asked for, however many pages. */
  const readAll = async (filter: Omit<ExpensesFilter, 'cursor' | 'limit'>) => {
    if (!token) throw new Error('signed out');
    const first = await api.expenses(token, branch.id, { ...filter, limit: ALL });
    const expenses = [...first.expenses];
    for (let next = first.next; next;) {
      const page = await api.expenses(token, branch.id, { ...filter, limit: ALL, cursor: next });
      expenses.push(...page.expenses);
      next = page.next;
    }
    return { ...first, expenses };
  };

  const excel = async (filter: Omit<ExpensesFilter, 'cursor' | 'limit'>) => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await readAll(filter);
      const column = (key: Parameters<typeof columnKey>[0]) => t(columnKey(key));
      const columns = (
        ['day', 'category', 'paidTo', 'method', 'bill', 'note', 'tax', 'amount', 'by'] as const
      ).map(column);
      const row = (e: Expense): Cell[] => [
        fileDay(clock, e.day),
        e.category.name,
        e.paidTo ?? '',
        text.method(e.method),
        e.billNumber ?? '',
        e.note ?? '',
        e.tax ?? '',
        e.amount,
        e.added.by ?? '',
      ];
      // Oldest first, as an account book reads.
      const oldest = [...data.expenses].reverse();
      const cancelled = oldest.filter((e) => e.cancelled);
      const workbook = toXlsxBook([
        {
          name: t('adminExpenses.report.sheets.summary'),
          columns: [t('adminExpenses.report.item'), t('adminExpenses.report.value')],
          rows: [
            [t('adminDateRange.from'), fileDay(clock, data.from)],
            [t('adminDateRange.to'), fileDay(clock, data.to)],
            [t('adminExpenses.total'), data.total.amount],
            [t('adminExpenses.report.columns.tax'), data.total.tax],
            ...data.byCategory.map((c): Cell[] => [c.name, c.amount]),
            ...data.byMethod.map((m): Cell[] => [text.method(m.method), m.amount]),
          ],
        },
        {
          name: t('adminExpenses.report.sheets.list'),
          columns,
          rows: oldest.filter((e) => !e.cancelled).map(row),
        },
        ...(cancelled.length > 0
          ? [
              {
                name: t('adminExpenses.report.sheets.cancelled'),
                columns: [...columns, column('reason')],
                rows: cancelled.map((e) => [...row(e), e.cancelled?.reason ?? '']),
              },
            ]
          : []),
      ]);
      downloadXlsx(workbook, `${fileName(data)}.xlsx`);
    } catch {
      showToast(t('adminExpenses.excelFailed'), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,
    excel,
    print: (data: ExpensesResponse, expenses: readonly Expense[], cut: boolean, period: string) =>
      printer.other(
        <ExpensesDoc
          data={data}
          shown={expenses.filter((e) => !e.cancelled)}
          cut={cut}
          period={period}
        />,
        fileName(data),
      ),
    sheet: printer.sheet,
  };
}

const columnKey = (
  key:
    'day' | 'category' | 'paidTo' | 'method' | 'bill' | 'note' | 'tax' | 'amount' | 'by' | 'reason',
) => `adminExpenses.report.columns.${key}` as const;
