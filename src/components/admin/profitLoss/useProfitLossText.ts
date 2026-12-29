'use client';

import type { ProfitLossReport } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import {
  deliveriesPath,
  expensesPath,
  navFor,
  orderHistoryPath,
  paymentHistoryPath,
  reservationHistoryPath,
  salesPath,
  stockReportPath,
  stockTabPath,
  ADMIN_LINKS,
  type AdminNavId,
} from '@/lib/adminNav';
import { hasFeature } from '@/lib/adminPlan';
import { RECORD_LIMITS, rangeProblem, type DayRange } from '@/lib/dayRange';
import type { ProfitCheck, ProfitLine } from '@/lib/profitLoss';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/** The page a figure comes from, for the same days. */
export interface Source {
  /** "Expenses", as the menu says it. */
  page: string;
  href: string;
}

/** One thing to check: what, why, and the page that puts it right (where they may open it). */
export interface CheckText {
  title: string;
  body: string;
  source?: Source;
}

/**
 * Profit & loss in words, the same on the page, on paper and in Excel: each line of the statement
 * and the page it comes from, and what to check.
 */
export function useProfitLossText(days: DayRange) {
  const t = useContent('common');
  const { branch, region, can, isOff, money, clock } = useAdminWorkspace();
  const { amount } = usePaymentText();
  const pages = navFor(can, isOff).map((item) => item.id);
  /** The tax's own name: GST in India, VAT elsewhere. */
  const tax = t(`adminSettings.tax.taxNames.${region.country === 'IN' ? 'gst' : 'vat'}`);

  /** Only pages the staff member may open. */
  const source = (id: AdminNavId, href: string): Source | undefined =>
    pages.includes(id) ? { page: t(`adminShell.nav.${id}`), href } : undefined;
  /** Stock, deliveries and bookings list a few months at a time: no link where they'd show other days. */
  const listed = rangeProblem(days, clock.dayKey(new Date()), RECORD_LIMITS) === null;
  const record: typeof source = (id, href) => (listed ? source(id, href) : undefined);

  return {
    amount,
    tax,
    /** "18.4%". */
    percent: (value: number) =>
      t('adminProfitLoss.statement.percent', {
        percent: value < 0 ? `−${Math.abs(value).toFixed(1)}` : value.toFixed(1),
      }),
    /**
     * Amounts that read as one column: whole while every one is, else all to the paisa, so the
     * lines visibly add up to their totals.
     */
    column: (values: readonly (number | null)[]) =>
      values.every((v) => v === null || Number.isInteger(v))
        ? money.format
        : (value: number) => money.formatMinor(money.toMinor(value)),
    /** A line's words; what turned the other way says so ("Net loss", "Money off suppliers' bills"). */
    line: (line: ProfitLine): string => {
      const value = line.now || line.before || 0;
      switch (line.key) {
        case 'category':
          return line.name ?? '';
        case 'missing':
        case 'moved':
        case 'extras':
          return t(`adminProfitLoss.${value > 0 ? 'reversed' : 'lines'}.${line.key}`);
        case 'grossProfit':
        case 'netProfit':
          return t(`adminProfitLoss.${(line.now ?? 0) < 0 ? 'reversed' : 'lines'}.${line.key}`);
        default:
          return t(`adminProfitLoss.lines.${line.key}`, { tax });
      }
    },
    /** In place of a figure there isn't: a cost nobody recorded, or the profit it holds back. */
    none: ({ kind }: ProfitLine): string =>
      t(`adminProfitLoss.kpi.${kind === 'result' ? 'noFigure' : 'notRecorded'}`),
    /** Where a line comes from; totals come from the lines above them. */
    lineSource: ({ key }: ProfitLine): Source | undefined => {
      switch (key) {
        case 'netSales':
        case 'serviceCharge':
        case 'deliveryFees':
        case 'roundOff':
        case 'other':
        case 'waived':
          return source('sales', salesPath(days));
        case 'refunds':
          return source('payments', paymentHistoryPath(days, 'refunds'));
        case 'advancesKept':
          return record('reservations', reservationHistoryPath(days));
        case 'cooked':
        case 'missing':
          // "Where stock went" is Inventory Advanced's; every stock change is there without it.
          return record(
            'inventory',
            stockReportPath(hasFeature(branch, 'inventoryAdvanced') ? 'usage' : 'ledger', days),
          );
        case 'wasted':
          return record('inventory', stockReportPath('wastage', days));
        case 'moved':
          return record('inventory', stockReportPath('ledger', days));
        case 'delivered':
        case 'returned':
        case 'tax':
        case 'extras':
          return record('purchasing', deliveriesPath(days));
        case 'category':
          return source('expenses', expensesPath(days));
        default:
          return undefined;
      }
    },
    /** `before`: the name of the months compared with. */
    check: (
      check: ProfitCheck,
      basis: NonNullable<ProfitLossReport['food']>['basis'],
      before: string,
    ): CheckText => {
      const expenses = source('expenses', expensesPath(days));
      const onDays = listed ? days : undefined;
      const purchases = source('purchasing', deliveriesPath(onDays));
      switch (check.key) {
        case 'noFood':
          return {
            title: t('adminProfitLoss.checks.noFood.title'),
            body: t(`adminProfitLoss.checks.noFood.${basis}`),
            source: basis === 'used' ? source('inventory', stockTabPath('today')) : purchases,
          };
        case 'noRunning':
        case 'onlyDrawer':
          return {
            title: t(`adminProfitLoss.checks.${check.key}.title`),
            body: t(`adminProfitLoss.checks.${check.key}.body`),
            source: expenses,
          };
        case 'unfinished':
          return {
            title: t('adminProfitLoss.checks.unfinished.title'),
            body: t('adminProfitLoss.checks.unfinished.body'),
          };
        case 'absent':
          return {
            title: t('adminProfitLoss.checks.absent.title'),
            body: t('adminProfitLoss.checks.absent.body', {
              list: check.categories
                .map((c) =>
                  t('adminProfitLoss.checks.absent.item', {
                    name: c.name,
                    amount: amount(c.amount),
                  }),
                )
                .join(', '),
              period: before,
            }),
            source: expenses,
          };
        case 'lowFood':
          return {
            title: t('adminProfitLoss.checks.lowFood.title'),
            body: t(`adminProfitLoss.checks.lowFood.${basis}`, {
              percent: check.percent,
              target: check.target,
            }),
            source:
              basis === 'used' ? source('inventory', stockReportPath('ledger', onDays)) : purchases,
          };
        case 'unpriced':
          return {
            title: t.plural('adminProfitLoss.checks.unpriced.title', check.count),
            body: t('adminProfitLoss.checks.unpriced.body'),
            source: purchases,
          };
        case 'noRecipe':
          return {
            title: t.plural('adminProfitLoss.checks.noRecipe.title', check.count),
            body: t('adminProfitLoss.checks.noRecipe.body'),
            source: source('inventory', stockTabPath('recipes')),
          };
        case 'noCost':
          return {
            title: t.plural('adminProfitLoss.checks.noCost.title', check.count),
            body: t('adminProfitLoss.checks.noCost.body'),
            source: source('inventory', stockTabPath('stock')),
          };
        case 'paidOut':
          return {
            title: t('adminProfitLoss.checks.paidOut.title', { amount: amount(check.amount) }),
            body: t('adminProfitLoss.checks.paidOut.body'),
            source: source('cash', ADMIN_LINKS.cash),
          };
        case 'unpaid':
          return {
            title: t.plural('adminProfitLoss.checks.unpaid.title', check.count),
            body: t('adminProfitLoss.checks.unpaid.body', { amount: amount(check.amount) }),
            source: source('orders', orderHistoryPath(days, 'unpaid')),
          };
        case 'drawer':
          return {
            title: t(`adminProfitLoss.checks.drawer.${check.amount < 0 ? 'short' : 'over'}`, {
              amount: amount(Math.abs(check.amount)),
            }),
            body: t('adminProfitLoss.checks.drawer.body'),
            source: source('cash', ADMIN_LINKS.cash),
          };
      }
    },
  };
}
