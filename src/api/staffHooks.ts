'use client';

import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useAdminToken } from '@/hooks/useAdminSession';
import { api } from './endpoints';
import type { MovementsQuery } from '@/types/inventory';
import { isMockApi } from './config';
import { isRemovedProof } from './client';
import type {
  AdminOrdersFilter,
  AdminSignInRequest,
  ReservationsFilter,
  PaymentHistoryQuery,
  OrderHistoryQuery,
  AuditQuery,
  ExpensesFilter,
  ProfitLossQuery,
} from './contracts';
import { liveRefresh } from './liveState';
import {
  BRANCH_SERVICE_REFRESH_MS,
  adminBranchesQuery,
  devSetupRestaurantsQuery,
  platformClientQuery,
  platformOwnersQuery,
  platformClientsQuery,
  platformPackagesQuery,
  platformPaymentsQuery,
  platformFeaturesQuery,
  platformAddonsQuery,
  platformSettingsQuery,
  platformLegalQuery,
  devSetupTemplatesQuery,
  devSetupClientsQuery,
  adminOffersQuery,
  adminPromoCodesQuery,
  adminSearchSuggestionsQuery,
  adminCartSuggestionsQuery,
  requestHistoryQuery,
  adminRolesQuery,
  paymentProofQuery,
  cashRegisterQuery,
  guestHistoryQuery,
  knownGuestQuery,
  staffSearchQuery,
  cashSessionQuery,
  cashDayQuery,
  cashReportQuery,
  kitchenReportQuery,
  profitLossQuery,
  salesReportQuery,
  salesByBranchQuery,
  inventoryAlertsQuery,
  inventoryItemQuery,
  inventoryMovementsQuery,
  inventoryStockQuery,
  ingredientsQuery,
  recipeQuery,
  recipesQuery,
  inventoryDashboardQuery,
  stockBatchesQuery,
  stockCountsQuery,
  stockCountQuery,
  stockTransfersQuery,
  inventoryUsageQuery,
  suppliersQuery,
  featuresQuery,
  stationsQuery,
  restaurantLegalQuery,
  purchaseOrdersQuery,
  purchaseOrderQuery,
  receiptsQuery,
  receiptQuery,
  priceChangesQuery,
  payablesQuery,
  purchaseReturnsQuery,
  adminStaffQuery,
  branchOrdersQuery,
  branchSettingsQuery,
  floorLayoutQuery,
  floorPlanQuery,
  tableDetailQuery,
  tableQrCodeQuery,
  tableQrCodesQuery,
  reservationHistoryQuery,
  reservationsQuery,
  branchServiceQuery,
  serviceSummaryQuery,
  expenseCategoriesQuery,
  type ProofSource,
} from './staffQueries';

/* Staff screens' hooks (admin, kitchen, platform, developer setup); guest hooks are in ./hooks. */

/**
 * Payments › History: the days' sums (from the first page) and their transactions, a page at a
 * time (`fetchNextPage` for more).
 */
export function usePaymentHistory(
  branchId: string | undefined,
  query: Omit<PaymentHistoryQuery, 'cursor'>,
) {
  const token = useAdminToken();
  return useInfiniteQuery({
    queryKey: ['admin', 'payment-history', branchId, token, query] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) =>
            api.paymentHistory(token, branchId, {
              ...query,
              ...(pageParam ? { cursor: pageParam } : {}),
            })
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

/**
 * Payments: today's money as it's taken (each payment counted when it was taken, whatever day
 * the order was placed): the totals, then the matching payments and refunds, 50 at a time.
 * Keyed under the service, so a payment or refund (and the branch's live events) read it again
 * at once; polled like the orders meanwhile.
 */
export function useTodayPayments(
  branchId: string | undefined,
  query: Omit<PaymentHistoryQuery, 'cursor'>,
) {
  const token = useAdminToken();
  return useInfiniteQuery({
    queryKey: ['admin', 'service', 'payments-today', branchId, token, query] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) =>
            api.paymentHistory(token, branchId, {
              ...query,
              ...(pageParam ? { cursor: pageParam } : {}),
            })
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
    placeholderData: (previous) => previous,
  });
}

/**
 * Payments › To collect: refunds still to hand back in person, however old (ADR-107). Keyed
 * under the service, so a change to an order, a refund handed over (and the branch's live
 * events) read it again at once; polled like the orders meanwhile.
 */
export function useHandBacks(branchId: string | undefined) {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'service', 'hand-backs', branchId, token] as const,
    queryFn: token && branchId ? () => api.handBacks(token, branchId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
    placeholderData: (previous) => previous,
  });
}

/**
 * Orders › History: the days' sums (from the first page) and their orders, 30 at a time
 * (`fetchNextPage` for more). Keyed under the service, so a payment or refund taken on an order
 * refreshes it.
 */
export function useOrderHistory(
  branchId: string | undefined,
  query: Omit<OrderHistoryQuery, 'cursor' | 'limit'>,
) {
  const token = useAdminToken();
  return useInfiniteQuery({
    queryKey: ['admin', 'service', 'order-history', branchId, token, query] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) =>
            api.orderHistory(token, branchId, {
              ...query,
              ...(pageParam ? { cursor: pageParam } : {}),
            })
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

/** My open shift at the branch (null: not on shift); backend only (`enabled` false: none read). */
export const useCurrentShift = (branchId: string | undefined, enabled = true) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'shift', 'current', branchId, token] as const,
    queryFn: token && branchId && enabled ? () => api.currentShift(token, branchId) : skipToken,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
};

/** Settings › Rota: the week holding `week` ("YYYY-MM-DD"). */
export const useRotaWeek = (branchId: string | undefined, week: string | undefined) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'rota', 'week', branchId, token, week] as const,
    queryFn: token && branchId && week ? () => api.rotaWeek(token, branchId, week) : skipToken,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
};

/** My published shifts (staff home); not read while `enabled` is false. */
export const useMyRota = (branchId: string | undefined, enabled = true) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'rota', 'mine', branchId, token] as const,
    queryFn: token && branchId && enabled ? () => api.myRota(token, branchId) : skipToken,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
  });
};

/** Team › Rota: time off and swaps to decide (planners); polled for the Team badge. */
export const useRotaRequests = (branchId: string | undefined, enabled = true) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'rota', 'requests', branchId, token] as const,
    queryFn: token && branchId && enabled ? () => api.rotaRequests(token, branchId) : skipToken,
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    refetchOnWindowFocus: true,
  });
};

/** Whom to ask for a swap: everyone here but me. */
export const useRotaColleagues = (branchId: string | undefined, enabled = true) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'rota', 'colleagues', branchId, token] as const,
    queryFn: token && branchId && enabled ? () => api.rotaColleagues(token, branchId) : skipToken,
    staleTime: 5 * 60_000,
  });
};

/** Team › Shifts: the shifts started on these days. */
export const useShifts = (branchId: string | undefined, range: { from: string; to: string }) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'shift', 'list', branchId, token, range] as const,
    queryFn: token && branchId ? () => api.shifts(token, branchId, range) : skipToken,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
};

/** Table sections: who can cover tables at the branch (none: nothing read); with the floor. */
export const useSectionWaiters = (branchId: string | undefined) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'service', 'section-waiters', branchId, token] as const,
    queryFn: token && branchId ? () => api.sectionWaiters(token, branchId) : skipToken,
    staleTime: 30_000,
  });
};

/** One order at the branch by its code (none: nothing read); refreshed with the service. */
export const branchOrderQuery = (
  token: string | null,
  branchId: string | undefined,
  id: string | null,
) =>
  queryOptions({
    queryKey: ['admin', 'service', 'order', branchId, token, id] as const,
    queryFn: token && branchId && id ? () => api.branchOrder(token, branchId, id) : skipToken,
    staleTime: 15_000,
  });

export const useBranchOrder = (branchId: string | undefined, id: string | null) =>
  useQuery(branchOrderQuery(useAdminToken(), branchId, id));

/** Requests › History: the branch's requests on these days (of one kind, or all). */
/**
 * Admin › Audit log: who did what on these days (as filtered), newest first, 100 at a time
 * ("Load more" reads the next). The server's only.
 */
export function useAuditLog(branchId: string | undefined, query: Omit<AuditQuery, 'before'>) {
  const token = useAdminToken();
  return useInfiniteQuery({
    queryKey: ['admin', 'audit', branchId, token, query] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) =>
            api.auditLog(token, branchId, { ...query, ...(pageParam ? { before: pageParam } : {}) })
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    staleTime: 15_000,
    placeholderData: (previous) => previous,
  });
}

/**
 * Payments › Invoices: the invoices and credit notes issued on these days, a page at a time
 * (`fetchNextPage` for more). The server's only.
 */
export function useInvoices(
  branchId: string | undefined,
  query: { from: string; to: string; kind?: 'invoice' | 'creditNote' },
) {
  const token = useAdminToken();
  return useInfiniteQuery({
    queryKey: ['admin', 'invoices', branchId, token, query] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) =>
            api.invoices(token, branchId, { ...query, ...(pageParam ? { cursor: pageParam } : {}) })
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    staleTime: 15_000,
    placeholderData: (previous) => previous,
  });
}

/** One invoice or credit note in full, as issued, to see and print. */
export function useInvoice(branchId: string | undefined, invoiceId: string | null) {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'invoices', branchId, token, 'one', invoiceId] as const,
    queryFn:
      token && branchId && invoiceId ? () => api.invoice(token, branchId, invoiceId) : skipToken,
  });
}

export const useRequestHistory = (
  branchId: string | undefined,
  from: string,
  to: string,
  kind?: 'waiter' | 'bill' | 'kitchen',
) => useQuery(requestHistoryQuery(useAdminToken(), branchId, from, to, kind));

/**
 * GET /admin/branches: the branches the signed-in admin manages (`data` is the list), read
 * with the session on this device; idle while signed out.
 */
export const useAdminBranches = () => useQuery(adminBranchesQuery(useAdminToken()));

/**
 * GET /admin/branches/:branchId/service: the branch's open requests, today's orders and tables,
 * with the signed-in admin's session; polled every 15 s and refetched on returning to the tab.
 */
export const useBranchService = (branchId: string | undefined) =>
  useQuery(branchServiceQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/service/summary: the staff bar's counts and alerts. */
export const useServiceSummary = (branchId: string | undefined) =>
  useQuery(serviceSummaryQuery(useAdminToken(), branchId));

/**
 * GET /admin/branches/:branchId/orders: today's orders in full, or the filter's days and table;
 * polled like the service while `live` (the days reach today).
 */
export const useBranchOrders = (
  branchId: string | undefined,
  filter?: AdminOrdersFilter,
  live?: boolean,
) => useQuery(branchOrdersQuery(useAdminToken(), branchId, filter, live));

/** GET /admin/branches/:branchId/tables: every area with its tables; polled like the service. */
export const useFloorPlan = (branchId: string | undefined) =>
  useQuery(floorPlanQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/staff: everyone here, and the roles they can be given. */
export const useAdminStaff = (branchId: string | undefined) =>
  useQuery(adminStaffQuery(useAdminToken(), branchId));

/**
 * GET …/reservations/guests/:phone: a guest's no-shows and bookings, for a full number only
 * (`phone` null: nothing read). Backend only: `enabled` false (the mock) reads nothing.
 */
export const useGuestHistory = (
  branchId: string | undefined,
  phone: string | null,
  enabled = true,
) =>
  useQuery({
    ...guestHistoryQuery(useAdminToken(), branchId, phone ?? ''),
    enabled: enabled && phone !== null,
  });

/** POST …/search: orders and bookings for the search box (`q` null: nothing asked yet). */
export const useStaffSearch = (branchId: string | undefined, q: string | null) =>
  useQuery({ ...staffSearchQuery(useAdminToken(), branchId, q ?? ''), enabled: q !== null });

/** POST …/guests/known: a caller's details, for a full number only (`phone` null: nothing read). */
export const useKnownGuestRead = (
  branchId: string | undefined,
  phone: string | null,
  enabled = true,
) =>
  useQuery({
    ...knownGuestQuery(useAdminToken(), branchId, phone ?? ''),
    enabled: enabled && phone !== null,
  });

/**
 * GET /admin/branches/:branchId/cash-register: the drawer now and its history. Backend only:
 * `enabled` false (the mock) reads nothing.
 */
export const useCashRegister = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...cashRegisterQuery(useAdminToken(), branchId), enabled });

/** GET …/cash-register/days/:day: the day's register, cash, card and UPI, and its sign-off. */
export const useCashDay = (branchId: string | undefined, day: string) =>
  useQuery(cashDayQuery(useAdminToken(), branchId, day));

/**
 * GET …/expenses: the days' sums (from the first page) and their expenses, a page at a time
 * (`fetchNextPage` for more). Backend only.
 */
export function useExpenses(
  branchId: string | undefined,
  filter: Omit<ExpensesFilter, 'cursor'>,
  enabled = true,
) {
  const token = useAdminToken();
  return useInfiniteQuery({
    enabled,
    queryKey: ['admin', 'expenses', branchId, 'list', token, filter] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) =>
            api.expenses(token, branchId, {
              ...filter,
              ...(pageParam ? { cursor: pageParam } : {}),
            })
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (page) => page.next,
    placeholderData: keepPreviousData,
  });
}

/** GET …/expenses/from-drawer: what cash taken out can be for; not asked while `enabled` is false. */
export const useDrawerExpenseOptions = (branchId: string | undefined, enabled: boolean) => {
  const token = useAdminToken();
  return useQuery({
    queryKey: ['admin', 'expenses', branchId, 'from-drawer', token] as const,
    queryFn:
      token && branchId && enabled ? () => api.drawerExpenseOptions(token, branchId) : skipToken,
    // Without an answer cash is still taken out as before: no waiting for tries.
    retry: false,
  });
};

/** GET …/expenses/categories: the restaurant's own list, hidden ones too. Backend only. */
export const useExpenseCategories = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...expenseCategoriesQuery(useAdminToken(), branchId), enabled });

/** GET …/cash-register/report: closed sessions day by day, and by staff. */
export const useCashReport = (branchId: string | undefined, range: { from: string; to: string }) =>
  useQuery(cashReportQuery(useAdminToken(), branchId, range));

/** GET …/reports/sales: the manager's sales report; the last days' stay while new ones load. */
export const useSalesReport = (branchId: string | undefined, range: { from: string; to: string }) =>
  useQuery({
    ...salesReportQuery(useAdminToken(), branchId, range),
    placeholderData: keepPreviousData,
  });

/** GET …/reports/sales/branches: every branch side by side (none asked while `branchId` is unset). */
export const useSalesByBranch = (
  branchId: string | undefined,
  range: { from: string; to: string },
) =>
  useQuery({
    ...salesByBranchQuery(useAdminToken(), branchId, range),
    placeholderData: keepPreviousData,
  });

/** GET …/reports/kitchen: kitchen times; the last days' stay while new ones load. Backend only. */
export const useKitchenReport = (
  branchId: string | undefined,
  query: { from: string; to: string; station?: string },
) =>
  useQuery({
    ...kitchenReportQuery(useAdminToken(), branchId, query),
    placeholderData: keepPreviousData,
  });

/**
 * GET …/reports/profit-loss: profit & loss (nothing asked without a query). The last days' stay
 * while new ones load, but never another branch's. Backend only.
 */
export const useProfitLoss = (branchId: string | undefined, query: ProfitLossQuery | undefined) =>
  useQuery({
    ...profitLossQuery(useAdminToken(), branchId, query),
    placeholderData: (last, asked) => (asked?.queryKey[3] === branchId ? last : undefined),
  });

/** GET …/cash-register/sessions/:id: one session in full. */
export const useCashSession = (branchId: string | undefined, id: string) =>
  useQuery(cashSessionQuery(useAdminToken(), branchId, id));

/*
 * Inventory (backend only): `enabled` false (the mock, or staff without the permission) reads
 * nothing.
 */

/** GET …/inventory/stock */
export const useInventoryStock = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...inventoryStockQuery(useAdminToken(), branchId), enabled });

/** GET …/inventory/stock/:ingredientId */
export const useInventoryItem = (branchId: string | undefined, ingredientId: string) =>
  useQuery(inventoryItemQuery(useAdminToken(), branchId, ingredientId));

/** GET …/inventory/movements */
export const useInventoryMovements = (
  branchId: string | undefined,
  query: MovementsQuery,
  enabled = true,
) => useQuery({ ...inventoryMovementsQuery(useAdminToken(), branchId, query), enabled });

/** GET …/inventory/alerts */
export const useInventoryAlerts = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...inventoryAlertsQuery(useAdminToken(), branchId), enabled });

/** GET …/features: what the restaurant has switched on (backend only). */
export const useFeatures = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...featuresQuery(useAdminToken(), branchId), enabled });

/** GET …/stations: preparation stations and what goes to each (backend only). */
export const useStations = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...stationsQuery(useAdminToken(), branchId), enabled });

export const useRestaurantLegal = (branchId: string | undefined) =>
  useQuery(restaurantLegalQuery(useAdminToken(), branchId));

/* Purchasing (backend only): `enabled` false reads nothing. */

export const useSuppliers = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...suppliersQuery(useAdminToken(), branchId), enabled });

export const usePurchaseOrders = (
  branchId: string | undefined,
  query: { status?: string; supplier?: string },
  enabled = true,
) => useQuery({ ...purchaseOrdersQuery(useAdminToken(), branchId, query), enabled });

/** One order; none read without an id (a delivery not against an order, a new order). */
export const usePurchaseOrder = (branchId: string | undefined, id: string) =>
  useQuery({ ...purchaseOrderQuery(useAdminToken(), branchId, id), enabled: Boolean(id) });

/**
 * A delivery being received: the orders, and the one it's for (none without an id), read now and
 * not taken from an earlier read: one may have been sent, or part received, on another screen.
 */
export function useOrdersToReceive(branchId: string | undefined, id: string) {
  const token = useAdminToken();
  return {
    orders: useQuery({ ...purchaseOrdersQuery(token, branchId, {}), staleTime: 0 }),
    order: useQuery({
      ...purchaseOrderQuery(token, branchId, id),
      enabled: Boolean(id),
      staleTime: 0,
    }),
  };
}

export const useReceipts = (
  branchId: string | undefined,
  range: { from?: string; to?: string },
  enabled = true,
) => useQuery({ ...receiptsQuery(useAdminToken(), branchId, range), enabled });

export const useReceipt = (branchId: string | undefined, id: string) =>
  useQuery({ ...receiptQuery(useAdminToken(), branchId, id), enabled: Boolean(id) });

export const usePriceChanges = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...priceChangesQuery(useAdminToken(), branchId), enabled });

export const usePurchaseReturns = (
  branchId: string | undefined,
  range: { from?: string; to?: string },
  enabled = true,
) => useQuery({ ...purchaseReturnsQuery(useAdminToken(), branchId, range), enabled });

/** What each supplier is owed, with bought and paid in the days given. */
export const usePayables = (
  branchId: string | undefined,
  range: { from?: string; to?: string },
  enabled = true,
) => useQuery({ ...payablesQuery(useAdminToken(), branchId, range), enabled });

/** One supplier's bills and payments; its history a page at a time (`next`). */
export function useSupplierAccount(branchId: string | undefined, id: string) {
  const token = useAdminToken();
  return useInfiniteQuery({
    queryKey: ['admin', 'purchasing', branchId, 'account', id, token] as const,
    queryFn:
      token && branchId
        ? ({ pageParam }) => api.supplierAccount(token, branchId, id, pageParam || undefined)
        : skipToken,
    initialPageParam: '',
    getNextPageParam: (last) => last.next,
  });
}

/** GET …/inventory/batches (an item's, or by state) */
export const useStockBatches = (
  branchId: string | undefined,
  query: { ingredient?: string; status?: 'expiring' | 'expired' | 'unknown' },
  enabled = true,
) => useQuery({ ...stockBatchesQuery(useAdminToken(), branchId, query), enabled });

/** GET …/inventory/dashboard */
export const useInventoryDashboard = (
  branchId: string | undefined,
  scope: 'branch' | 'restaurant',
  enabled = true,
) => useQuery({ ...inventoryDashboardQuery(useAdminToken(), branchId, scope), enabled });

/** GET …/inventory/counts */
export const useStockCounts = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...stockCountsQuery(useAdminToken(), branchId), enabled });

/** GET …/inventory/counts/:id (none read without an id) */
export const useStockCount = (branchId: string | undefined, id: string) =>
  useQuery({ ...stockCountQuery(useAdminToken(), branchId, id), enabled: Boolean(id) });

/** GET …/inventory/transfers */
export const useStockTransfers = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...stockTransfersQuery(useAdminToken(), branchId), enabled });

/** GET …/inventory/usage */
export const useInventoryUsage = (
  branchId: string | undefined,
  range: { from?: string; to?: string },
  enabled = true,
) => useQuery({ ...inventoryUsageQuery(useAdminToken(), branchId, range), enabled });

/** GET …/inventory/recipes */
export const useRecipes = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...recipesQuery(useAdminToken(), branchId), enabled });

/** GET …/inventory/recipes/:dishSlug */
export const useRecipe = (branchId: string | undefined, slug: string) =>
  useQuery(recipeQuery(useAdminToken(), branchId, slug));

/** GET …/inventory/ingredients */
export const useIngredients = (branchId: string | undefined, enabled = true) =>
  useQuery({ ...ingredientsQuery(useAdminToken(), branchId), enabled });

/**
 * A proof photo, as an object URL for an <img> (let go when it's no longer shown), whether it
 * couldn't be read, and whether it was deleted after the restaurant's time for keeping them.
 */
export function usePaymentProof(
  branchId: string | undefined,
  key: string,
  source: ProofSource = 'payments',
) {
  const photo = useQuery(paymentProofQuery(useAdminToken(), branchId, key, source));
  const url = useMemo(
    () => (photo.data ? URL.createObjectURL(photo.data) : undefined),
    [photo.data],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const removed = isRemovedProof(photo.error);
  return { url, failed: photo.isError && !removed, removed };
}

/** GET /admin/branches/:branchId/roles: the roles staff can be given, and every permission. */
export const useAdminRoles = (branchId: string | undefined) =>
  useQuery(adminRolesQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/offers: the branch's automatic offers, paused ones too. */
export const useAdminOffers = (branchId: string | undefined) =>
  useQuery(adminOffersQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/promo-codes: the branch's promo codes, with how often each was used. */
export const useAdminPromoCodes = (branchId: string | undefined) =>
  useQuery(adminPromoCodesQuery(useAdminToken(), branchId));

/** Admin › Menu › Search suggestions: what guests see now, and where each came from. */
export const useAdminSearchSuggestions = (branchId: string | undefined) =>
  useQuery(adminSearchSuggestionsQuery(useAdminToken(), branchId));

/** Admin › Menu › Suggestions › Cart: the settings, and a guest's view with `preview` in the cart. */
export const useAdminCartSuggestions = (branchId: string | undefined, preview?: string) =>
  useQuery(adminCartSuggestionsQuery(useAdminToken(), branchId, preview));

/** GET /admin/branches/:branchId/reservations: bookings from today on; polled like the floor. */
export const useReservations = (branchId: string | undefined) =>
  useQuery(reservationsQuery(useAdminToken(), branchId));

/** GET …/reservations?from=&to=: the bookings on the days picked (Reservations › History). */
export const useReservationHistory = (branchId: string | undefined, filter: ReservationsFilter) =>
  useQuery(reservationHistoryQuery(useAdminToken(), branchId, filter));

/** GET /admin/branches/:branchId/settings: the branch's settings, to edit, and their choices. */
export const useBranchSettings = (branchId: string | undefined) =>
  useQuery(branchSettingsQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/floors: the floor plan as staff set it up, to edit. */
export const useFloorLayout = (branchId: string | undefined) =>
  useQuery(floorLayoutQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/tables/qr-codes: the link to print on each table. */
export const useTableQrCode = (branchId: string | undefined, table: number) =>
  useQuery(tableQrCodeQuery(useAdminToken(), branchId, table));
export const useTableQrCodes = (branchId: string | undefined) =>
  useQuery(tableQrCodesQuery(useAdminToken(), branchId));

/** GET /admin/branches/:branchId/tables/:table: one table's open orders and requests. */
export const useTableDetail = (branchId: string | undefined, table: number) =>
  useQuery(tableDetailQuery(useAdminToken(), branchId, table));

/**
 * The mock server's demo staff login, for testers: null until loaded (after hydration) and
 * always null with a real backend (NEXT_PUBLIC_API_MOCK=false), which never loads the mock.
 */
export function useDemoAdminAccount(): AdminSignInRequest | null {
  const [account, setAccount] = useState<AdminSignInRequest | null>(null);
  useEffect(() => {
    if (!isMockApi()) return;
    let active = true;
    void import('./mock/demoAdmin').then(({ DEMO_ADMIN }) => {
      if (active) setAccount({ identity: DEMO_ADMIN.email, password: DEMO_ADMIN.password });
    });
    return () => {
      active = false;
    };
  }, []);
  return account;
}

/** The restaurants the developer setup page made (GET /dev/setup/restaurants, with its key). */
export function useSetupRestaurants(key: string | null) {
  return useQuery(devSetupRestaurantsQuery(key));
}

/** Every client and its branches, for loading a menu (GET /dev/setup/clients, with the key). */
export function useSetupClients(key: string | null) {
  return useQuery(devSetupClientsQuery(key));
}

/** Every client with its package (GET /platform/clients, with the platform key). */
export function usePlatformClients(key: string | null) {
  return useQuery(platformClientsQuery(key));
}

/** One client in full (GET /platform/clients/:id). */
export function usePlatformClient(key: string | null, id: string | null) {
  return useQuery(platformClientQuery(key, id));
}

/** One client's owners, its restaurant-wide logins (GET /platform/clients/:id/owners). */
export function usePlatformOwners(key: string | null, id: string | null) {
  return useQuery(platformOwnersQuery(key, id));
}

/** The packages (GET /platform/plans). */
export function usePlatformPackages(key: string | null) {
  return useQuery(platformPackagesQuery(key));
}

/** Money received and the latest payments (GET /platform/payments). */
export function usePlatformPayments(key: string | null) {
  return useQuery(platformPaymentsQuery(key));
}

/** The feature catalog (GET /platform/features). */
export function usePlatformFeatures(key: string | null) {
  return useQuery(platformFeaturesQuery(key));
}

/** The add-on catalog (GET /platform/addons). */
export function usePlatformAddons(key: string | null) {
  return useQuery(platformAddonsQuery(key));
}

/** Restova's default privacy notice and terms (GET /platform/legal). */
export function usePlatformLegal(key: string | null) {
  return useQuery(platformLegalQuery(key));
}

/** The platform's settings (GET /platform/settings). */
export function usePlatformSettings(key: string | null) {
  return useQuery(platformSettingsQuery(key));
}

/** The sample JSON and the prompt for Claude the developer setup page downloads. */
export function useSetupTemplates(key: string | null) {
  return useQuery(devSetupTemplatesQuery(key));
}
