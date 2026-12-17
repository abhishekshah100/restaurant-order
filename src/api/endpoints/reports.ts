import { apiGet } from '../client';
import type { BranchSalesReport, KitchenReport, SalesReport } from '../contracts';
import { bearer, searchOf, seg } from './shared';

/** Reports for managers (`reports.view`). */
export const reportsApi = {
  salesReport: (token: string, branchId: string, range: { from: string; to: string }) =>
    apiGet<SalesReport>(
      `admin/branches/${seg(branchId)}/reports/sales${searchOf(range)}`,
      bearer(token),
    ),
  salesByBranch: (token: string, branchId: string, range: { from: string; to: string }) =>
    apiGet<BranchSalesReport>(
      `admin/branches/${seg(branchId)}/reports/sales/branches${searchOf(range)}`,
      bearer(token),
    ),
  kitchenReport: (
    token: string,
    branchId: string,
    query: { from: string; to: string; station?: string },
  ) =>
    apiGet<KitchenReport>(
      `admin/branches/${seg(branchId)}/reports/kitchen${searchOf(query)}`,
      bearer(token),
    ),
};
