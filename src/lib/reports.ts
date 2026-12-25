import type { PlanFeature } from '@/api/contracts/platform';
import type { IconName } from '@/components/ui/Icon/iconNames';
import type { AdminBranch, StaffPermission } from '@/types/admin';
import {
  ADMIN_LINKS,
  PURCHASING_READERS,
  deliveriesPath,
  kitchenTimesPath,
  orderHistoryPath,
  paymentHistoryPath,
  profitLossPath,
  reservationHistoryPath,
  salesPath,
  stockReportPath,
  type AdminNavId,
} from './adminNav';
import { hasFeature, offFeature } from './adminPlan';

/*
 * Reports › All reports: every report in the app on one page, by what it's about. Only links:
 * each report keeps its own page, address and rules. Names and lines are content keys
 * (common › adminReports.items.<id>). A new report: one line here.
 */

export type ReportId =
  | 'sales'
  | 'profitLoss'
  | 'payments'
  | 'invoices'
  | 'refunds'
  | 'orders'
  | 'cash'
  | 'expenses'
  | 'kitchen'
  | 'wastage'
  | 'stockChanges'
  | 'stockUsage'
  | 'stockCharts'
  | 'deliveries'
  | 'attendance'
  | 'requests'
  | 'activity'
  | 'bookings';

export type ReportGroupId = 'money' | 'kitchen' | 'stock' | 'staff' | 'bookings';

export interface ReportLink {
  id: ReportId;
  href: string;
  icon: IconName;
  /** The nav page it's in: hidden with it when the package leaves that out. */
  page: AdminNavId;
  /** Shown to staff holding any of these at the branch: who the report itself opens for. */
  needs: readonly StaffPermission[];
  /** A feature it needs beyond its page's. */
  feature?: PlanFeature;
}

const REPORTS: Record<ReportGroupId, readonly ReportLink[]> = {
  money: [
    { id: 'sales', href: salesPath(), icon: 'chart', page: 'sales', needs: ['reports.view'] },
    {
      id: 'profitLoss',
      href: profitLossPath(),
      icon: 'scales',
      page: 'profitLoss',
      needs: ['profit.view'],
    },
    {
      id: 'payments',
      href: paymentHistoryPath(),
      icon: 'card',
      page: 'payments',
      needs: ['payments.collect', 'reports.view'],
    },
    {
      id: 'invoices',
      href: ADMIN_LINKS.invoices,
      icon: 'receipt',
      page: 'payments',
      needs: ['payments.collect', 'reports.view'],
    },
    {
      id: 'cash',
      href: ADMIN_LINKS.cashHistory,
      icon: 'cash',
      page: 'cash',
      needs: ['cash.manage', 'cash.review'],
    },
    {
      id: 'expenses',
      href: ADMIN_LINKS.expenses,
      icon: 'list',
      page: 'expenses',
      needs: ['expenses.manage'],
    },
    {
      id: 'refunds',
      href: ADMIN_LINKS.refunds,
      icon: 'refresh',
      page: 'refunds',
      needs: ['refunds.give', 'orders.cancel', 'reports.view'],
    },
    {
      id: 'orders',
      href: orderHistoryPath(),
      icon: 'history',
      page: 'orders',
      needs: ['orders.view'],
    },
  ],
  kitchen: [
    {
      id: 'kitchen',
      href: kitchenTimesPath(),
      icon: 'flame',
      page: 'kitchenTimes',
      needs: ['reports.view'],
    },
    {
      id: 'wastage',
      href: stockReportPath('wastage'),
      icon: 'trash',
      page: 'inventory',
      needs: ['inventory.view', 'inventory.wastage'],
    },
  ],
  stock: [
    {
      id: 'stockChanges',
      href: stockReportPath('ledger'),
      icon: 'history',
      page: 'inventory',
      needs: ['inventory.view'],
    },
    {
      id: 'stockUsage',
      href: stockReportPath('usage'),
      icon: 'bag',
      page: 'inventory',
      needs: ['inventory.view'],
      feature: 'inventoryAdvanced',
    },
    {
      id: 'stockCharts',
      href: stockReportPath('dashboard'),
      icon: 'chart',
      page: 'inventory',
      needs: ['inventory.view'],
      feature: 'inventoryAdvanced',
    },
    {
      id: 'deliveries',
      href: deliveriesPath(),
      icon: 'tag',
      page: 'purchasing',
      needs: PURCHASING_READERS,
    },
  ],
  staff: [
    {
      id: 'attendance',
      href: ADMIN_LINKS.attendance,
      icon: 'clock',
      page: 'team',
      needs: ['reports.view', 'attendance.fix'],
    },
    {
      id: 'requests',
      href: ADMIN_LINKS.requestHistory,
      icon: 'bell',
      page: 'requests',
      needs: ['orders.view'],
    },
    {
      id: 'activity',
      href: ADMIN_LINKS.audit,
      icon: 'shield',
      page: 'audit',
      needs: ['audit.view'],
    },
  ],
  bookings: [
    {
      id: 'bookings',
      href: reservationHistoryPath(),
      icon: 'calendar',
      page: 'reservations',
      needs: ['reservations.manage'],
    },
  ],
};

const GROUPS: readonly ReportGroupId[] = ['money', 'kitchen', 'stock', 'staff', 'bookings'];

/**
 * The reports a staff member may open at the branch (`can` from useAdminWorkspace), in their
 * groups: without those the package leaves out, and groups with none left out.
 */
export const reportsFor = (
  can: (...permissions: StaffPermission[]) => boolean,
  branch: Pick<AdminBranch, 'features' | 'plan'>,
) =>
  GROUPS.map((group) => ({
    group,
    reports: REPORTS[group].filter(
      (r) =>
        can(...r.needs) &&
        !offFeature(branch, r.page) &&
        (!r.feature || hasFeature(branch, r.feature)),
    ),
  })).filter((g) => g.reports.length > 0);
