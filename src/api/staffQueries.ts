import { queryOptions, skipToken } from '@tanstack/react-query';
import type { MovementsQuery } from '@/types/inventory';
import { isRemovedProof } from './client';
import type {
  AdminBranchesResponse,
  AdminOrdersFilter,
  ProfitLossQuery,
  ReservationsFilter,
} from './contracts';
import { api } from './endpoints';
import { liveRefresh } from './liveState';

/* Staff screens' reads (admin, kitchen, platform, developer setup); guest reads are in ./queries. */

const adminBranchList = (data: AdminBranchesResponse) => data.branches;

/**
 * GET /admin/branches: the branches the signed-in admin manages, keyed by their session token
 * (another sign-in reads them afresh); idle while signed out.
 */
/** GET /dev/setup/restaurants: the restaurants the developer setup page made (with its key). */
export const devSetupRestaurantsQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['dev-setup', 'restaurants', key] as const,
    queryFn: key ? () => api.setupRestaurants(key) : skipToken,
    retry: false,
  });

/** GET /dev/setup/clients: every client and its branches, for loading a menu (with the key). */
export const devSetupClientsQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['dev-setup', 'clients', key] as const,
    queryFn: key ? () => api.setupClients(key) : skipToken,
    retry: false,
  });

/** GET /dev/setup/templates: the sample JSON and the prompt for Claude (they change with deploys). */
export const devSetupTemplatesQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['dev-setup', 'templates', key] as const,
    queryFn: key ? () => api.setupTemplates(key) : skipToken,
    staleTime: Infinity,
    retry: false,
  });

/** GET /platform/clients: every client with its package (with the platform key). */
export const platformClientsQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'clients', key] as const,
    queryFn: key ? () => api.platformClients(key) : skipToken,
    retry: false,
  });

/** GET /platform/clients/:id: one client in full, with its history. */
export const platformClientQuery = (key: string | null, id: string | null) =>
  queryOptions({
    queryKey: ['platform', 'client', id, key] as const,
    queryFn: key && id ? () => api.platformClient(key, id) : skipToken,
    retry: false,
  });

/** GET /platform/clients/:id/owners: its restaurant-wide logins. */
export const platformOwnersQuery = (key: string | null, id: string | null) =>
  queryOptions({
    queryKey: ['platform', 'owners', id, key] as const,
    queryFn: key && id ? () => api.platformClientOwners(key, id) : skipToken,
    retry: false,
  });

/** GET /platform/plans: the packages. */
export const platformPackagesQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'plans', key] as const,
    queryFn: key ? () => api.platformPackages(key) : skipToken,
    retry: false,
  });

/** GET /platform/payments: money received and the latest payments. */
export const platformPaymentsQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'payments', key] as const,
    queryFn: key ? () => api.platformPayments(key) : skipToken,
    retry: false,
  });

/** GET /platform/features: the feature catalog. */
export const platformFeaturesQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'features', key] as const,
    queryFn: key ? () => api.platformFeatures(key) : skipToken,
    retry: false,
  });

/** GET /platform/addons: the add-on catalog. */
export const platformAddonsQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'addons', key] as const,
    queryFn: key ? () => api.platformAddons(key) : skipToken,
    retry: false,
  });

/** GET /platform/settings */
export const platformSettingsQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'settings', key] as const,
    queryFn: key ? () => api.platformSettings(key) : skipToken,
    retry: false,
  });

/** GET /platform/legal */
export const platformLegalQuery = (key: string | null) =>
  queryOptions({
    queryKey: ['platform', 'legal', key] as const,
    queryFn: key ? () => api.platformLegal(key) : skipToken,
    retry: false,
  });

export const adminBranchesQuery = (token: string | null) =>
  queryOptions({
    queryKey: ['admin', 'branches', token] as const,
    queryFn: token ? () => api.adminBranches(token) : skipToken,
    staleTime: 60_000,
    select: adminBranchList,
  });

/** The waiter home polls the floor this often (and on returning to the tab). */
export const BRANCH_SERVICE_REFRESH_MS = 15_000;

/**
 * GET /admin/branches/:branchId/service: what the branch's floor staff need to act on now.
 * Polled every 15 s; idle while signed out or without a branch.
 */
export const branchServiceQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'service', branchId, token] as const,
    queryFn: token && branchId ? () => api.branchService(token, branchId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/**
 * GET /admin/branches/:branchId/service/summary: the board's counts and what alerts need, for the
 * staff bar on pages that don't show the board. Keyed and polled like the board.
 */
export const serviceSummaryQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'service', 'summary', branchId, token] as const,
    queryFn: token && branchId ? () => api.serviceSummary(token, branchId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/*
 * The floor plan and one table. Their keys start like the service's, so Done and Mark served
 * (which refresh ['admin', 'service']) refresh them too. Polled like the service.
 */

/** GET /admin/branches/:branchId/tables; idle while signed out or without a branch. */
export const floorPlanQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'service', 'tables', branchId, token] as const,
    queryFn: token && branchId ? () => api.floorPlan(token, branchId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/** GET /admin/branches/:branchId/tables/:table; idle while signed out or without a branch. */
export const tableDetailQuery = (
  token: string | null,
  branchId: string | undefined,
  table: number,
) =>
  queryOptions({
    queryKey: ['admin', 'service', 'table', branchId, table, token] as const,
    queryFn: token && branchId ? () => api.tableDetail(token, branchId, table) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/**
 * GET /admin/branches/:branchId/orders: today's orders, or the filter's days and table; idle
 * while signed out or without a branch. Polled while `live` (the days reach today); past days
 * don't change on their own, so they're read once and kept.
 */
export const branchOrdersQuery = (
  token: string | null,
  branchId: string | undefined,
  filter: AdminOrdersFilter = {},
  live = true,
) =>
  queryOptions({
    queryKey: ['admin', 'service', 'orders', branchId, token, filter] as const,
    queryFn: token && branchId ? () => api.branchOrders(token, branchId, filter) : skipToken,
    staleTime: live ? 0 : PAST_ORDERS_STALE_MS,
    refetchOnWindowFocus: live,
    refetchInterval: live ? liveRefresh(BRANCH_SERVICE_REFRESH_MS) : false,
  });

/** How long past days' orders are trusted (a refund there is refetched by the mutation). */
const PAST_ORDERS_STALE_MS = 5 * 60_000;

/**
 * GET /admin/branches/:branchId/reservations: bookings from today on. Keyed like the floor, so
 * a booking seated or changed refreshes the floor plan and the other way round. Polled like it.
 */
/** GET …/reservations/guests/:phone: how a guest's bookings ended (while staff book them). */
export const guestHistoryQuery = (
  token: string | null,
  branchId: string | undefined,
  phone: string,
) =>
  queryOptions({
    queryKey: ['admin', 'service', 'reservations', 'guest', branchId, phone, token] as const,
    queryFn: token && branchId ? () => api.guestHistory(token, branchId, phone) : skipToken,
    staleTime: 60_000,
  });

/** POST …/search: the orders and bookings found. Kept a minute at most: personal data. */
export const staffSearchQuery = (token: string | null, branchId: string | undefined, q: string) =>
  queryOptions({
    queryKey: ['admin', 'staff-search', branchId, q, token] as const,
    queryFn: token && branchId ? () => api.staffSearch(token, branchId, q) : skipToken,
    staleTime: 10_000,
    gcTime: 60_000,
  });

/** POST …/guests/known: what the branch knows of a caller. Kept a minute at most: personal data. */
export const knownGuestQuery = (
  token: string | null,
  branchId: string | undefined,
  phone: string,
) =>
  queryOptions({
    queryKey: ['admin', 'known-guest', branchId, phone, token] as const,
    queryFn: token && branchId ? () => api.knownGuest(token, branchId, phone) : skipToken,
    staleTime: 10_000,
    gcTime: 60_000,
    // Only a help: an API without it, or a lost answer, shows nothing.
    retry: false,
  });

export const reservationsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'service', 'reservations', branchId, token] as const,
    queryFn: token && branchId ? () => api.reservations(token, branchId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/**
 * GET /admin/branches/:branchId/reservations?from=&to=: the bookings on past days (Reservations ›
 * History). Under the same key as the live list, so a booking changed refreshes it too; not
 * polled (past days don't change on their own).
 */
export const reservationHistoryQuery = (
  token: string | null,
  branchId: string | undefined,
  filter: ReservationsFilter,
) =>
  queryOptions({
    queryKey: ['admin', 'service', 'reservations', branchId, token, filter] as const,
    queryFn: token && branchId ? () => api.reservations(token, branchId, filter) : skipToken,
    staleTime: PAST_ORDERS_STALE_MS,
  });

/** GET /admin/branches/:branchId/offers: every automatic offer, to manage (Settings › Offers). */
export const adminOffersQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'offers', branchId, token] as const,
    queryFn: token && branchId ? () => api.offers(token, branchId) : skipToken,
  });

/** GET …/promo-codes: every promo code with its uses, to manage (Settings › Offers). */
export const adminPromoCodesQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'promo-codes', branchId, token] as const,
    queryFn: token && branchId ? () => api.promoCodes(token, branchId) : skipToken,
  });

/** GET …/service-requests/history: Requests › History for these days and kind. */
export const requestHistoryQuery = (
  token: string | null,
  branchId: string | undefined,
  from: string,
  to: string,
  kind?: 'waiter' | 'bill' | 'kitchen',
) =>
  queryOptions({
    queryKey: ['admin', 'request-history', branchId, token, from, to, kind ?? 'all'] as const,
    queryFn:
      token && branchId ? () => api.requestHistory(token, branchId, { from, to, kind }) : skipToken,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });

/** GET /admin/branches/:branchId/menu/suggestions: Admin › Menu › Search suggestions. */
export const adminSearchSuggestionsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'search-suggestions', branchId, token] as const,
    queryFn: token && branchId ? () => api.adminSearchSuggestions(token, branchId) : skipToken,
  });

/** GET /admin/branches/:branchId/menu/cart-suggestions: the Cart tab, previewing `preview`. */
export const adminCartSuggestionsQuery = (
  token: string | null,
  branchId: string | undefined,
  preview?: string,
) =>
  queryOptions({
    queryKey: ['admin', 'cart-suggestions', branchId, token, preview ?? null] as const,
    queryFn:
      token && branchId ? () => api.adminCartSuggestions(token, branchId, preview) : skipToken,
    placeholderData: (previous) => previous,
  });

/** GET /admin/branches/:branchId/staff: everyone here, and the roles they can be given. */
export const adminStaffQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'staff', branchId, token] as const,
    queryFn: token && branchId ? () => api.staff(token, branchId) : skipToken,
  });

/** GET /admin/branches/:branchId/roles: the roles staff can be given, and every permission. */
export const adminRolesQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'roles', branchId, token] as const,
    queryFn: token && branchId ? () => api.roles(token, branchId) : skipToken,
  });

/**
 * GET /admin/branches/:branchId/cash-register: whether the drawer is open (cash needs it), and
 * its sessions. Polled like the service while shown (another device may open or close it).
 */
export const cashRegisterQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'cash-register', branchId, token] as const,
    queryFn: token && branchId ? () => api.cashRegister(token, branchId) : skipToken,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/** GET …/expenses/categories: the restaurant's own list, hidden ones too. */
export const expenseCategoriesQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'expenses', branchId, 'categories', token] as const,
    queryFn: token && branchId ? () => api.expenseCategories(token, branchId) : skipToken,
  });

/** GET …/cash-register/days/:day: the day's register (today's changes while shown). */
export const cashDayQuery = (token: string | null, branchId: string | undefined, day: string) =>
  queryOptions({
    queryKey: ['admin', 'cash-register', branchId, 'day', day, token] as const,
    queryFn: token && branchId ? () => api.cashDay(token, branchId, day) : skipToken,
  });

/** GET …/cash-register/report: closed sessions day by day, and by staff. */
export const cashReportQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from: string; to: string },
) =>
  queryOptions({
    queryKey: ['admin', 'cash-register', branchId, 'report', range.from, range.to, token] as const,
    queryFn: token && branchId ? () => api.cashReport(token, branchId, range) : skipToken,
  });

/** GET …/reports/sales: the manager's sales report for some days. */
export const salesReportQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from: string; to: string },
) =>
  queryOptions({
    queryKey: ['admin', 'reports', 'sales', branchId, range.from, range.to, token] as const,
    queryFn: token && branchId ? () => api.salesReport(token, branchId, range) : skipToken,
    // Past days don't change; today does as orders come in.
    staleTime: 60_000,
  });

/** GET …/reports/sales/branches: the restaurant's branches side by side for some days. */
export const salesByBranchQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from: string; to: string },
) =>
  queryOptions({
    queryKey: [
      'admin',
      'reports',
      'sales-branches',
      branchId,
      range.from,
      range.to,
      token,
    ] as const,
    queryFn: token && branchId ? () => api.salesByBranch(token, branchId, range) : skipToken,
    staleTime: 60_000,
  });

/** GET …/reports/kitchen: how long the kitchen took on some days, whole tickets or one station's part. */
export const kitchenReportQuery = (
  token: string | null,
  branchId: string | undefined,
  { from, to, station }: { from: string; to: string; station?: string },
) =>
  queryOptions({
    queryKey: ['admin', 'reports', 'kitchen', branchId, from, to, station, token] as const,
    queryFn:
      token && branchId
        ? () => api.kitchenReport(token, branchId, { from, to, station })
        : skipToken,
    staleTime: 60_000,
  });

/**
 * GET …/reports/profit-loss: what the branch earned, spent and had left on some days. Read afresh
 * each time it's opened: the costs it says are missing are often added just before.
 */
export const profitLossQuery = (
  token: string | null,
  branchId: string | undefined,
  query: ProfitLossQuery | undefined,
) =>
  queryOptions({
    queryKey: ['admin', 'reports', 'profit-loss', branchId, query, token] as const,
    queryFn: token && branchId && query ? () => api.profitLoss(token, branchId, query) : skipToken,
    staleTime: 0,
  });

/** GET …/cash-register/sessions/:id: one session in full (a closed one doesn't change). */
export const cashSessionQuery = (token: string | null, branchId: string | undefined, id: string) =>
  queryOptions({
    queryKey: ['admin', 'cash-session', branchId, id, token] as const,
    queryFn: token && branchId ? () => api.cashSession(token, branchId, id) : skipToken,
  });

/* Inventory (backend only): everything under ['admin', 'inventory', branchId], which the branch's
 * `inventory` event and every inventory change make stale. */

/** GET …/inventory/stock: what the branch tracks and how it stands (polled while shown). */
export const inventoryStockQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'stock', token] as const,
    queryFn: token && branchId ? () => api.inventoryStock(token, branchId) : skipToken,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/** GET …/inventory/stock/:ingredientId: one item and its latest ledger rows. */
export const inventoryItemQuery = (
  token: string | null,
  branchId: string | undefined,
  ingredientId: string,
) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'item', ingredientId, token] as const,
    queryFn: token && branchId ? () => api.inventoryItem(token, branchId, ingredientId) : skipToken,
  });

/** GET …/inventory/movements: the ledger for some days (and a kind or an item). */
export const inventoryMovementsQuery = (
  token: string | null,
  branchId: string | undefined,
  query: MovementsQuery,
) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'movements', query, token] as const,
    queryFn: token && branchId ? () => api.inventoryMovements(token, branchId, query) : skipToken,
  });

/** GET …/inventory/alerts: what's low or out (the nav's badge, the kitchen). */
export const inventoryAlertsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'alerts', token] as const,
    queryFn: token && branchId ? () => api.inventoryAlerts(token, branchId) : skipToken,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

/** GET …/inventory/recipes: every dish, its recipe coverage and food cost. */
export const recipesQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'recipes', token] as const,
    queryFn: token && branchId ? () => api.recipes(token, branchId) : skipToken,
  });

/** GET …/inventory/recipes/:dishSlug: one dish's parts, recipe and portion costs. */
export const recipeQuery = (token: string | null, branchId: string | undefined, slug: string) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'recipe', slug, token] as const,
    queryFn: token && branchId ? () => api.recipe(token, branchId, slug) : skipToken,
  });

/** GET …/features: the restaurant's optional modules (backend only). */
export const featuresQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'features', branchId, token] as const,
    queryFn: token && branchId ? () => api.features(token, branchId) : skipToken,
  });

/** GET …/stations: the branch's preparation stations and what goes to each (backend only). */
export const stationsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'stations', branchId, token] as const,
    queryFn: token && branchId ? () => api.stations(token, branchId) : skipToken,
  });

/** GET /admin/branches/:branchId/legal (the restaurant's, so any of its branches answers). */
export const restaurantLegalQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'legal', branchId, token] as const,
    queryFn: token && branchId ? () => api.restaurantLegal(token, branchId) : skipToken,
  });

export const suppliersQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'suppliers', token] as const,
    queryFn: token && branchId ? () => api.suppliers(token, branchId) : skipToken,
  });

export const purchaseOrdersQuery = (
  token: string | null,
  branchId: string | undefined,
  query: { status?: string; supplier?: string },
) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'orders', query, token] as const,
    queryFn: token && branchId ? () => api.purchaseOrders(token, branchId, query) : skipToken,
  });

export const purchaseOrderQuery = (
  token: string | null,
  branchId: string | undefined,
  id: string,
) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'order', id, token] as const,
    queryFn: token && branchId ? () => api.purchaseOrder(token, branchId, id) : skipToken,
  });

export const receiptsQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from?: string; to?: string },
) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'receipts', range, token] as const,
    queryFn: token && branchId ? () => api.receipts(token, branchId, range) : skipToken,
  });

export const receiptQuery = (token: string | null, branchId: string | undefined, id: string) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'receipt', id, token] as const,
    queryFn: token && branchId ? () => api.receipt(token, branchId, id) : skipToken,
  });

export const priceChangesQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'price-changes', token] as const,
    queryFn: token && branchId ? () => api.priceChanges(token, branchId) : skipToken,
  });

export const purchaseReturnsQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from?: string; to?: string },
) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'returns', range, token] as const,
    queryFn: token && branchId ? () => api.purchaseReturns(token, branchId, range) : skipToken,
  });

/** What each supplier is owed (`purchase.pay`); without days, this month's bought and paid. */
export const payablesQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from?: string; to?: string },
) =>
  queryOptions({
    queryKey: ['admin', 'purchasing', branchId, 'payables', range, token] as const,
    queryFn: token && branchId ? () => api.payables(token, branchId, range) : skipToken,
  });

export const stockBatchesQuery = (
  token: string | null,
  branchId: string | undefined,
  query: { ingredient?: string; status?: 'expiring' | 'expired' | 'unknown' },
) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'batches', query, token] as const,
    queryFn: token && branchId ? () => api.stockBatches(token, branchId, query) : skipToken,
  });

export const inventoryDashboardQuery = (
  token: string | null,
  branchId: string | undefined,
  scope: 'branch' | 'restaurant',
) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'dashboard', scope, token] as const,
    queryFn: token && branchId ? () => api.inventoryDashboard(token, branchId, scope) : skipToken,
    refetchInterval: liveRefresh(BRANCH_SERVICE_REFRESH_MS),
  });

export const stockCountsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'counts', token] as const,
    queryFn: token && branchId ? () => api.stockCounts(token, branchId) : skipToken,
  });

export const stockCountQuery = (token: string | null, branchId: string | undefined, id: string) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'count', id, token] as const,
    queryFn: token && branchId ? () => api.stockCount(token, branchId, id) : skipToken,
  });

export const stockTransfersQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'transfers', token] as const,
    queryFn: token && branchId ? () => api.stockTransfers(token, branchId) : skipToken,
  });

export const inventoryUsageQuery = (
  token: string | null,
  branchId: string | undefined,
  range: { from?: string; to?: string },
) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'usage', range, token] as const,
    queryFn: token && branchId ? () => api.inventoryUsage(token, branchId, range) : skipToken,
  });

/** GET …/inventory/ingredients: the restaurant's ingredients and categories. */
export const ingredientsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'inventory', branchId, 'ingredients', token] as const,
    queryFn: token && branchId ? () => api.ingredients(token, branchId) : skipToken,
  });

/** Where a proof photo is kept: payments and deposits, wastage, or expenses. */
export type ProofSource = 'payments' | 'inventory' | 'expenses';

/**
 * GET /admin/branches/:branchId/payment-proofs/:key: a proof photo's bytes (private: the admin's
 * token). A photo never changes (its key is its content's hash), so it's read once.
 */
export const paymentProofQuery = (
  token: string | null,
  branchId: string | undefined,
  key: string,
  /** Where it's kept: a payment's or deposit's, a wastage entry's, or an expense's. */
  source: ProofSource = 'payments',
) =>
  queryOptions({
    queryKey: ['admin', 'payment-proof', source, branchId, key, token] as const,
    queryFn:
      token && branchId
        ? () =>
            source === 'inventory'
              ? api.inventoryProof(token, branchId, key)
              : source === 'expenses'
                ? api.expenseProof(token, branchId, key)
                : api.paymentProof(token, branchId, key)
        : skipToken,
    staleTime: Infinity,
    // Once more after a hiccup; never for a photo deleted after the time they're kept.
    retry: (failures, error) => failures < 1 && !isRemovedProof(error),
  });

/** GET /admin/branches/:branchId/floors: the floor plan to edit; it changes rarely. */
export const floorLayoutQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'floor-layout', branchId, token] as const,
    queryFn: token && branchId ? () => api.floorLayout(token, branchId) : skipToken,
    staleTime: 60_000,
  });

/** GET /admin/branches/:branchId/settings: what the Settings pages edit; it changes rarely. */
export const branchSettingsQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'settings', branchId, token] as const,
    queryFn: token && branchId ? () => api.branchSettings(token, branchId) : skipToken,
    staleTime: 60_000,
  });

/** GET /admin/branches/:branchId/tables/qr-codes: the links to print; they change rarely. */
/** One table's QR code (Show QR on its page): each time it's opened is audited, so kept a while. */
export const tableQrCodeQuery = (
  token: string | null,
  branchId: string | undefined,
  table: number,
) =>
  queryOptions({
    queryKey: ['admin', 'qr-code', branchId, table, token] as const,
    queryFn: token && branchId ? () => api.tableQrCode(token, branchId, table) : skipToken,
    staleTime: 10 * 60_000,
  });

export const tableQrCodesQuery = (token: string | null, branchId: string | undefined) =>
  queryOptions({
    queryKey: ['admin', 'qr-codes', branchId, token] as const,
    queryFn: token && branchId ? () => api.tableQrCodes(token, branchId) : skipToken,
    staleTime: 10 * 60_000,
  });
