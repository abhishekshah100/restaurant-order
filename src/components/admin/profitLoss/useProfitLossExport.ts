'use client';

import type { ProfitLossReport } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { foodCompares, periodName, profitChecks, profitLines } from '@/lib/profitLoss';
import { downloadXlsx, toXlsxBook, type Cell } from '@/lib/xlsx';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { Compared } from './ProfitLossReport';
import { useProfitLossText } from './useProfitLossText';

/**
 * Downloads profit & loss as an Excel workbook, in the page's words: what it covers, the statement
 * (amounts as numbers, costs with a minus, so a column adds up in Excel) and what to check.
 */
export function useProfitLossExport() {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const text = useProfitLossText({ from: '', to: '' });

  return (data: ProfitLossReport, compared: Compared | null, file: string) => {
    const period = periodName(data, clock.calendar);
    const before = compared?.data ?? null;
    const periodBefore = compared ? periodName(compared.days, clock.calendar) : '';
    const figure = (key: 'branch' | 'period' | 'compared' | 'generated') =>
      t(`adminSales.export.figures.${key}`);
    const note = t('adminProfitLoss.export.note');
    const about: Cell[][] = [
      [figure('branch'), branch.name],
      [figure('period'), period],
      ...(compared ? [[figure('compared'), `${periodBefore} (${compared.span})`]] : []),
      ...(data.food
        ? [
            [
              t('adminProfitLoss.export.food'),
              t(`adminProfitLoss.statement.countedAs.${data.food.basis}`),
            ],
          ]
        : []),
      [figure('generated'), clock.dateTime(data.generatedAt)],
      [note, t('adminProfitLoss.statement.footer')],
      ...(data.taxClaimed
        ? [[note, t('adminProfitLoss.statement.taxClaimed', { tax: text.tax })]]
        : []),
      ...(data.food ? [] : [[note, t('adminProfitLoss.statement.noStock')]]),
      ...(before && !foodCompares(data, before)
        ? [[note, t('adminProfitLoss.statement.notCompared', { period: periodBefore })]]
        : []),
    ];
    const statement = profitLines(data, before).map((line): Cell[] => [
      text.line(line),
      line.now ?? text.none(line),
      line.share ?? '',
      ...(compared ? [line.before ?? ''] : []),
    ]);
    const checks = profitChecks(data, before).map((check): Cell[] => {
      const { title, body } = text.check(check, data.food?.basis ?? 'bought', periodBefore);
      return [title, body];
    });
    downloadXlsx(
      toXlsxBook([
        {
          name: t('adminSales.export.sheets.report'),
          columns: [t('adminSales.export.columns.item'), t('adminSales.export.columns.value')],
          rows: about,
        },
        {
          name: t('adminProfitLoss.export.statement'),
          columns: [
            t('adminProfitLoss.statement.line'),
            period,
            t('adminProfitLoss.statement.share'),
            ...(compared ? [periodBefore] : []),
          ],
          rows: statement,
        },
        ...(checks.length > 0
          ? [
              {
                name: t('adminProfitLoss.checks.title'),
                columns: [t('adminProfitLoss.export.check'), t('adminProfitLoss.export.why')],
                rows: checks,
              },
            ]
          : []),
      ]),
      file,
    );
  };
}
