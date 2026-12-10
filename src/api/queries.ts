import { queryOptions, skipToken } from '@tanstack/react-query';
import { TRACK_REFRESH_MS } from '@/lib/orders';
import type { FloorPlanLayout } from '@/types/admin';
import type { BranchConfig, BranchLiveStatus, BranchSummary } from '@/types/branch';
import type { HelpTopics } from '@/types/help';
import type { MovementsQuery } from '@/types/inventory';
import type { MenuData } from '@/types/menu';
import type { OrdersResponse } from '@/types/order';
import type { BranchPromotions } from '@/types/promotion';
import type { Restaurant } from '@/types/restaurant';
import { apiGet, isRemovedProof } from './client';
import type {
  AdminBranchesResponse,
  AdminOrdersFilter,
  LegalDoc,
  OrderLineRequest,
  ReservationsFilter,
} from './contracts';
import { api } from './endpoints';
import { liveRefresh } from './liveState';
import type common from '../../public/api/content/common.json';
import type home from '../../public/api/content/home.json';
import type menu from '../../public/api/content/menu.json';
import type cart from '../../public/api/content/cart.json';
import type checkout from '../../public/api/content/checkout.json';
import type orders from '../../public/api/content/orders.json';
import type service from '../../public/api/content/service.json';
import type status from '../../public/api/content/status.json';
import type kitchen from '../../public/api/content/kitchen.json';
import type legal from '../../public/api/content/legal.json';

/* ---------- Screen copy: GET /content/<namespace> ---------- */

/** Every piece of on-screen text, grouped by area. Each is one endpoint (public/api/content). */
export const CONTENT_NAMESPACES = [
  'common',
  'home',
  'menu',
  'cart',
  'checkout',
  'orders',
  'service',
  'status',
  'kitchen',
  'legal',
] as const;
export type ContentNamespace = (typeof CONTENT_NAMESPACES)[number];

/** The shape of each namespace, taken from its JSON so keys are checked at compile time. */
export interface ContentMap {
  common: typeof common;
  home: typeof home;
  menu: typeof menu;
  cart: typeof cart;
  checkout: typeof checkout;
  orders: typeof orders;
  service: typeof service;
  status: typeof status;
  kitchen: typeof kitchen;
  legal: typeof legal;
}

export const contentQuery = <N extends ContentNamespace>(ns: N) =>
  queryOptions({
    queryKey: ['content', ns] as const,
    queryFn: () => apiGet<ContentMap[N]>(`content/${ns}`),
    // Copy changes only with a deploy.
    staleTime: Infinity,
  });

/* ---------- Domain data ---------- */

/** GET /restaurant: the brand (name, social links, default branch). */
export const restaurantQuery = () =>
  queryOptions({
    queryKey: ['restaurant'] as const,
    queryFn: () => apiGet<Restaurant>('restaurant'),
    staleTime: Infinity,
  });

/**
 * GET /branches: every location in brief (where, its week and status, its modes). Read once per
 * visit (again after 10 minutes, or when the guest comes back to the tab); the status, which
 * staff change during service, is polled on its own (branchStatusQuery).
 */
export const branchesQuery = () =>
  queryOptions({
    queryKey: ['branches'] as const,
    queryFn: () => apiGet<BranchSummary[]>('branches'),
    staleTime: BRANCHES_REFRESH_MS,
    refetchOnWindowFocus: true,
  });

/**
 * GET /branches/:id/config: one branch's rules for ordering there (money, taxes, payments, each
 * mode's rules), read for the guest's own branch only, and trusted as long as the list.
 */
export const branchConfigQuery = (branchId: string) =>
  queryOptions({
    queryKey: ['branches', branchId, 'config'] as const,
    queryFn: () => apiGet<BranchConfig>(`branches/${branchId}/config`),
    staleTime: BRANCHES_REFRESH_MS,
    refetchOnWindowFocus: true,
  });

/** How long the branches' details are trusted before they're read again. */
const BRANCHES_REFRESH_MS = 10 * 60_000;

/**
 * GET /branches/:id/status: just whether the branch is open, paused or closed, and until when.
 * Pages where guests order poll it (BranchStatusWatch), so a pause reaches them within a minute.
 */
export const branchStatusQuery = (branchId: string) =>
  queryOptions({
    queryKey: ['branches', branchId, 'status'] as const,
    queryFn: () => apiGet<BranchLiveStatus>(`branches/${branchId}/status`),
    staleTime: BRANCH_STATUS_REFRESH_MS,
  });

/**
 * How often pages where guests order check the branch's status, for what staff change without
 * notice (a pause, a close). Scheduled changes (last orders, the next session) are checked at
 * their time (useBranchStatusPolling).
 */
export const BRANCH_STATUS_REFRESH_MS = 3 * 60_000;

/** GET /branches/:id/menu: one branch's categories, dishes (in its currency) and curated lists. */
export const branchMenuQuery = (branchId: string) =>
  queryOptions({
    queryKey: ['branches', branchId, 'menu'] as const,
    queryFn: () => apiGet<MenuData>(`branches/${branchId}/menu`),
    // Staff mark dishes sold out and back during service: read again after a minute.
    staleTime: MENU_REFRESH_MS,
    refetchOnWindowFocus: true,
  });

/**
 * GET /branches/:branchId/menu/suggestions: the search screen's "Trending tonight" and "Popular
 * at…" (from orders and staff's picks), read again like the menu.
 */
export const searchSuggestionsQuery = (branchId: string) =>
  queryOptions({
    queryKey: ['branches', branchId, 'search-suggestions'] as const,
    queryFn: () => api.searchSuggestions(branchId),
    staleTime: MENU_REFRESH_MS,
  });

/**
 * GET /branches/:branchId/menu/cart-suggestions: "Goes well with your order" for the cart's
 * dishes (sorted, so the same cart is one query). While a changed cart's answer comes, the last
 * one stays (without the dishes now in the cart).
 */
export const cartSuggestionsQuery = (branchId: string, dishes: readonly string[]) =>
  queryOptions({
    queryKey: ['branches', branchId, 'cart-suggestions', [...dishes].sort().join(',')] as const,
    queryFn: () => api.cartSuggestions(branchId, [...dishes].sort()),
    staleTime: MENU_REFRESH_MS,
    enabled: dishes.length > 0,
    placeholderData: (previous) => previous,
  });

/** How long a menu read is trusted before it's read again (sold out, back on, new dishes). */
const MENU_REFRESH_MS = 60_000;

/**
 * GET /branches/:id/promotions: one branch's promo codes and automatic offers (happy hour).
 * They can change during the day, so they're re-read after a minute like the branches.
 */
export const branchPromotionsQuery = (branchId: string) =>
  queryOptions({
    queryKey: ['branches', branchId, 'promotions'] as const,
    queryFn: () => apiGet<BranchPromotions>(`branches/${branchId}/promotions`),
    staleTime: 60_000,
  });

/**
 * GET /branches/:id/floors: the branch's areas and tables. The mock server's seed for the
 * floor plan (api/mock/seed); staff screens read GET /admin/branches/:branchId/tables.
 */
export const branchFloorsQuery = (branchId: string) =>
  queryOptions({
    queryKey: ['branches', branchId, 'floors'] as const,
    queryFn: () => apiGet<FloorPlanLayout>(`branches/${branchId}/floors`),
    staleTime: 60_000,
  });

/**
 * GET /orders: the drawn order history (each order names its branch) and the delivery riders.
 * It's the mock server's seed (api/mock/seed), not read by screens: they read orders through
 * the server-owned endpoints below.
 */
export const orderHistoryQuery = () =>
  queryOptions({
    queryKey: ['orders', 'history'] as const,
    queryFn: () => apiGet<OrdersResponse>('orders'),
    staleTime: Infinity,
  });

/** GET /help: the Help page topics that open in a dialog. */
export const helpQuery = () =>
  queryOptions({
    queryKey: ['help'] as const,
    queryFn: () => apiGet<HelpTopics>('help'),
    staleTime: Infinity,
  });

/* ---------- Server-owned reads (api/contracts) ---------- */

/*
 * These change on the server (orders move along, other tabs pay or ask for the bill), so they
 * are never stale for long: refetched on mount and when the guest comes back to the tab.
 * Keys start with 'orders' / 'service-requests' so a write can invalidate them together.
 */

/** GET /orders/:id: one order with its live status; polled every 30 s while `live`; idle without an id. */
export const orderQuery = (id: string | undefined) =>
  queryOptions({
    queryKey: ['orders', 'detail', id] as const,
    queryFn: id ? () => api.getOrder(id) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => (query.state.data?.live ? TRACK_REFRESH_MS : false),
  });

/** GET /sessions/:id/wifi: the guest Wi-Fi for a seated guest (Help page); idle without a session. */
export const sessionWifiQuery = (sessionId: string | undefined) =>
  queryOptions({
    queryKey: ['session', sessionId, 'wifi'] as const,
    queryFn: sessionId ? () => api.sessionWifi(sessionId) : skipToken,
    staleTime: 5 * 60_000,
  });

/** GET /sessions/:id/orders: the guest's orders (My orders); polled while any is live. */
export const sessionOrdersQuery = (sessionId: string | undefined) =>
  queryOptions({
    queryKey: ['orders', 'session', sessionId] as const,
    queryFn: sessionId ? () => api.sessionOrders(sessionId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.orders.some((o) => o.live) ? TRACK_REFRESH_MS : false,
  });

/** GET /tables/:branchId/:table/orders: this visit's orders at the table (the bill). */
export const tableOrdersQuery = (branchId: string, table: number, enabled: boolean) =>
  queryOptions({
    queryKey: ['orders', 'table', branchId, table] as const,
    queryFn: enabled ? () => api.tableOrders(branchId, table) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

/**
 * POST /delivery/quote: the fee, minimum order and ETA of delivering an item total to an area.
 * A calculation the server owns, read like a query: idle until there's an area, and the last
 * quote for the same area is shown while the total changes.
 */
export const deliveryQuoteQuery = (branchId: string, area: string | undefined, itemTotal: number) =>
  queryOptions({
    queryKey: ['delivery-quote', branchId, area, itemTotal] as const,
    queryFn: area ? () => api.quoteDelivery({ branchId, area, itemTotal }) : skipToken,
    staleTime: 60_000,
    placeholderData: (previous) => (previous?.area === area ? previous : undefined),
  });

/**
 * POST /promos/validate: what a promo code takes off the cart's lines. A calculation the server
 * owns, read like a query: idle without a code, re-read when the lines change (the last answer
 * for the same code is shown meanwhile), and a "no" (an error code) isn't retried.
 */
export const promoQuoteQuery = (
  sessionId: string | undefined,
  code: string | undefined,
  lines: readonly OrderLineRequest[],
) =>
  queryOptions({
    queryKey: ['promo-quote', sessionId, code, lines] as const,
    queryFn:
      sessionId && code
        ? () => api.validatePromo({ sessionId, code, lines: [...lines] })
        : skipToken,
    staleTime: 60_000,
    placeholderData: (previous) => (previous?.code === code ? previous : undefined),
  });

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

/** GET /sessions/:id/service-requests: this guest's pending waiter and bill requests. */
export const serviceRequestsQuery = (sessionId: string | undefined) =>
  queryOptions({
    queryKey: ['service-requests', sessionId] as const,
    queryFn: sessionId ? () => api.serviceRequests(sessionId) : skipToken,
    staleTime: 0,
    refetchOnWindowFocus: true,
    // So the guest sees staff on the way, and the request clear once it's dealt with.
    refetchInterval: SERVICE_REQUESTS_REFRESH_MS,
  });

/** A guest's open requests are read again this often (staff on the way, dealt with). */
const SERVICE_REQUESTS_REFRESH_MS = 15_000;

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

/** GET /legal/:doc?branchId= (backend only; the page falls back to its built-in text). */
export const guestLegalQuery = (doc: LegalDoc, branchId: string | null) =>
  queryOptions({
    queryKey: ['legal', doc, branchId] as const,
    queryFn: () => api.guestLegal(doc, branchId),
    retry: 1,
    staleTime: 60_000,
  });

/* Purchasing (backend only): everything under ['admin', 'purchasing', branchId]. */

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

/**
 * GET /admin/branches/:branchId/payment-proofs/:key: a proof photo's bytes (private: the admin's
 * token). A photo never changes (its key is its content's hash), so it's read once.
 */
export const paymentProofQuery = (
  token: string | null,
  branchId: string | undefined,
  key: string,
  /** Where it's kept: a payment's or deposit's, or a wastage entry's. */
  source: 'payments' | 'inventory' = 'payments',
) =>
  queryOptions({
    queryKey: ['admin', 'payment-proof', source, branchId, key, token] as const,
    queryFn:
      token && branchId
        ? () =>
            source === 'inventory'
              ? api.inventoryProof(token, branchId, key)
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
