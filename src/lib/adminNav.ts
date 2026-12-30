import type { IconName } from '@/components/ui/Icon/iconNames';
import type { AdminServiceCounts, StaffPermission } from '@/types/admin';
import type { StockAlertsResponse } from '@/types/inventory';
import type { OrderView } from './adminOrders';
import type { FoodBasis, OrderHistoryStatus } from '@/api/contracts';
import type { PaymentsView } from './adminPayments';
import type { DayRange } from './dayRange';
import { ADMIN_PATHS } from './adminBranches';

/*
 * The admin navigation, one list for every layout. The menu stays short: a page that belongs to
 * another (Refunds to Payments, the reports to Reports: PARENTS) is opened from there (menuFor).
 * The desktop sidebar shows the menu under group headings (Service, Money, Manage; Home first,
 * Settings at the foot); the mobile tab bar shows four pages and puts the rest of the menu in its
 * More sheet. Labels are content
 * keys (common › adminShell.nav.<id>). Each page shows for its own permissions (`needs`) and the
 * server lets those read what the page shows (access-catalog › READERS), so a role opens exactly
 * the pages its permissions name.
 */

export type AdminNavId =
  | 'home'
  | 'tables'
  | 'reservations'
  | 'team'
  | 'orders'
  | 'requests'
  | 'kitchen'
  | 'menu'
  | 'payments'
  | 'cash'
  | 'refunds'
  | 'expenses'
  | 'reports'
  | 'sales'
  | 'profitLoss'
  | 'kitchenTimes'
  | 'inventory'
  | 'purchasing'
  | 'audit'
  | 'settings';

/**
 * What the nav's badges count: the floor's counts (for staff who see the floor) and the stock
 * alerts (for staff with inventory), each when known.
 */
export interface NavCounts {
  service?: AdminServiceCounts;
  stock?: Pick<StockAlertsResponse, 'low' | 'out' | 'expiring' | 'expired'>;
  /** Time off and swaps waiting for a planner. */
  rotaRequests?: number;
}

/** The permissions that read the stock alerts (the server's READERS.inventoryList). */
export const INVENTORY_READERS: readonly StaffPermission[] = [
  'inventory.view',
  'inventory.manage',
  'inventory.adjust',
  'inventory.wastage',
  'inventory.count',
];

/** The permissions that open purchasing (the server's READERS.purchasing). */
export const PURCHASING_READERS: readonly StaffPermission[] = [
  'purchase.view',
  'purchase.manage',
  'purchase.approve',
  'purchase.receive',
];

/**
 * Where a page sits in the nav, by the work it's for: the floor during service, money, running
 * the place; Home above them and Settings at the foot.
 */
type AdminNavGroup = 'home' | 'service' | 'money' | 'manage' | 'settings';

/** The groups with a heading, in order (Home and Settings stand alone). */
const NAV_GROUPS = ['service', 'money', 'manage'] as const;

/** How many pages the phone's bottom bar holds (More is the fifth button). */
export const PHONE_TABS = 4;

export interface AdminNavItem {
  id: AdminNavId;
  href: string;
  icon: IconName;
  group: AdminNavGroup;
  /** The live count shown beside it, if any (0 while what it counts isn't known). */
  badge?: (counts: NavCounts) => number;
  /** Shown to staff holding any of these at the branch (everyone, without). */
  needs?: readonly StaffPermission[];
}

const section = (id: string) => `${ADMIN_PATHS.dashboard}${id}/`;

/** Every page, grouped and, in each group, the most used first: the order staff see them in. */
export const ADMIN_NAV: readonly AdminNavItem[] = [
  // The floor's home: the queue of what's waiting on the floor.
  { id: 'home', href: ADMIN_PATHS.dashboard, icon: 'home', group: 'home', needs: ['orders.view'] },

  /* Service: the floor and the kitchen, all day. */
  {
    id: 'tables',
    href: section('tables'),
    icon: 'table',
    group: 'service',
    needs: ['orders.view'],
  },
  {
    id: 'orders',
    href: section('orders'),
    icon: 'receipt',
    group: 'service',
    badge: ({ service }) => service?.readyToServe ?? 0,
    needs: ['orders.view'],
  },
  {
    id: 'requests',
    href: section('requests'),
    icon: 'bell',
    group: 'service',
    badge: ({ service }) =>
      service ? service.waiterCalls + service.billRequests + (service.kitchenMessages ?? 0) : 0,
    needs: ['orders.view'],
  },
  {
    id: 'reservations',
    href: section('reservations'),
    icon: 'calendar',
    group: 'service',
    needs: ['reservations.manage'],
  },
  // The kitchen has its own workspace (lib/kitchenNav), outside this shell.
  {
    id: 'kitchen',
    href: ADMIN_PATHS.kitchen,
    icon: 'chef',
    group: 'service',
    needs: ['kitchen.update'],
  },

  /* Money: taking it, the drawer, giving it back, what the place costs. */
  {
    id: 'payments',
    href: section('payments'),
    icon: 'card',
    group: 'money',
    needs: ['payments.collect', 'reports.view'],
  },
  {
    id: 'cash',
    href: section('cash'),
    icon: 'cash',
    group: 'money',
    needs: ['cash.manage', 'cash.review'],
  },
  {
    id: 'refunds',
    href: section('refunds'),
    icon: 'refresh',
    group: 'money',
    needs: ['refunds.give', 'orders.cancel', 'reports.view'],
  },
  {
    id: 'expenses',
    href: section('expenses'),
    icon: 'list',
    group: 'money',
    needs: ['expenses.manage'],
  },

  /* Manage: the menu, stock, buying, the team and the reports. */
  {
    id: 'menu',
    href: section('menu'),
    icon: 'menu',
    group: 'manage',
    needs: ['menu.manage', 'menu.availability.update'],
  },
  {
    id: 'inventory',
    href: section('inventory'),
    icon: 'bag',
    group: 'manage',
    badge: ({ stock }) => (stock ? stock.low + stock.out + stock.expiring + stock.expired : 0),
    needs: INVENTORY_READERS,
  },
  {
    id: 'purchasing',
    href: section('purchasing'),
    icon: 'tag',
    group: 'manage',
    needs: PURCHASING_READERS,
  },
  // Who works when (the rota), who came (attendance) and staff's requests.
  {
    id: 'team',
    href: section('team'),
    icon: 'clock',
    group: 'manage',
    badge: ({ rotaRequests }) => rotaRequests ?? 0,
    needs: ['rota.plan', 'reports.view', 'attendance.fix'],
  },

  // Every report on one page (lib/reports), and the reports with a page of their own.
  {
    id: 'reports',
    href: section('reports'),
    icon: 'grid',
    group: 'manage',
    // Whoever has a report to read; the floor and the kitchen keep their own pages' History.
    needs: ['reports.view', 'profit.view', 'audit.view', 'cash.review', 'inventory.view'],
  },
  { id: 'sales', href: section('sales'), icon: 'chart', group: 'manage', needs: ['reports.view'] },
  {
    id: 'profitLoss',
    href: section('profit-loss'),
    icon: 'scales',
    group: 'manage',
    needs: ['profit.view'],
  },
  {
    id: 'kitchenTimes',
    href: section('kitchen-times'),
    icon: 'flame',
    group: 'manage',
    needs: ['reports.view'],
  },
  { id: 'audit', href: section('audit'), icon: 'shield', group: 'manage', needs: ['audit.view'] },

  {
    id: 'settings',
    href: section('settings'),
    icon: 'sliders',
    group: 'settings',
    needs: ['branch.settings.manage', 'tables.manage', 'branches.manage', 'staff.manage'],
  },
];

/** Nav items under their group headings, groups with none left out. */
export const navGroups = (items: readonly AdminNavItem[]) =>
  NAV_GROUPS.map((group) => ({ group, items: items.filter((i) => i.group === group) })).filter(
    (g) => g.items.length > 0,
  );

/** The page another one is opened from, so the menu needn't list both. */
const PARENTS: Partial<Record<AdminNavId, AdminNavId>> = {
  requests: 'home',
  refunds: 'payments',
  purchasing: 'inventory',
  sales: 'reports',
  profitLoss: 'reports',
  kitchenTimes: 'reports',
  audit: 'reports',
};

type Can = (...permissions: StaffPermission[]) => boolean;

/**
 * An owner, or an Admin of the branch: they manage its staff, which a manager's role doesn't
 * (the web knows permissions, not role names; every package has this one).
 */
export const isOwner = (can: Can) => can('staff.manage');

/** The four pages on an owner's phone bar until they choose their own (Edit tabs). */
export const OWNER_TABS: readonly AdminNavId[] = ['home', 'orders', 'payments', 'reports'];

/**
 * The menu from the pages someone may open: a page is left to its parent where they can open
 * that too, and the parent then counts what waits on both. Requests only for an owner (Home
 * lists them); the staff who answer them all day keep it. `keep`: pages that stay on their own
 * (on the phone's bar).
 */
export function menuFor(
  pages: readonly AdminNavItem[],
  owner: boolean,
  keep: readonly AdminNavId[] = [],
): AdminNavItem[] {
  const inside = (item: AdminNavItem) =>
    !keep.includes(item.id) &&
    (item.id !== 'requests' || owner) &&
    pages.some((p) => p.id === PARENTS[item.id]);
  const folded = pages.filter(inside);
  return pages
    .filter((item) => !folded.includes(item))
    .map((item) => {
      const counted = [item, ...folded.filter((f) => PARENTS[f.id] === item.id)].filter(
        (i) => i.badge,
      );
      if (counted.length === 0 || (counted.length === 1 && counted[0] === item)) return item;
      return {
        ...item,
        badge: (counts) => counted.reduce((sum, i) => sum + (i.badge?.(counts) ?? 0), 0),
      };
    });
}

/** The menu item to mark for the page open: its own, or the one it's opened from. */
export const shownNavId = (menu: readonly AdminNavItem[], active: AdminNavId | undefined) =>
  active && !menu.some((i) => i.id === active) ? PARENTS[active] : active;

/** Two pages side by side in the work, switched at the top of either. */
const PAIRS: readonly (readonly [AdminNavId, AdminNavId])[] = [
  ['payments', 'refunds'],
  ['inventory', 'purchasing'],
];

/** The switch at the top of a page: it and its pair; none on the pages under them. */
export function pairFor(pages: readonly AdminNavItem[], pathname: string) {
  const open = pages.find((i) => i.href === withSlash(pathname));
  const pair = open && PAIRS.find((p) => p.includes(open.id));
  const both = pages.filter((i) => pair?.includes(i.id));
  return open && both.length === 2 ? { value: open.id, items: both } : undefined;
}

/**
 * The way back from a page the menu leaves to its parent (Sales → Reports); none for one with
 * the switch, one in the menu, or a page under it (which has its own).
 */
export function parentFor(
  pages: readonly AdminNavItem[],
  owner: boolean,
  pathname: string,
): AdminNavItem | undefined {
  const open = pages.find((i) => i.href === withSlash(pathname));
  if (!open || pairFor(pages, pathname)) return undefined;
  const menu = menuFor(pages, owner);
  return menu.includes(open) ? undefined : menu.find((i) => i.id === PARENTS[open.id]);
}

/**
 * The phone's bottom bar and its More sheet: a role's first pages in nav order (a waiter's
 * Home, Tables, Orders, Requests; a cashier's Payments, Cash register…), the rest of the menu in
 * More (`owner`: see menuFor). Settings is always in More. `chosen`: the pages the staff member put on their bar (Edit tabs,
 * on this phone); one they can no longer open drops out and the role's next page fills the gap.
 * The bar keeps nav order.
 */
export function splitTabs(
  items: readonly AdminNavItem[],
  chosen: readonly AdminNavId[] = [],
  owner = false,
) {
  const barred = items.filter((i) => i.group !== 'settings');
  const picked = barred.filter((i) => chosen.includes(i.id)).slice(0, PHONE_TABS);
  const filled = [...picked, ...barred.filter((i) => !picked.includes(i))].slice(0, PHONE_TABS);
  const onBar = filled.map((i) => i.id);
  const menu = menuFor(items, owner, onBar);
  return {
    tabs: menu.filter((i) => onBar.includes(i.id)),
    more: menu.filter((i) => !onBar.includes(i.id)),
  };
}

/** The pages that can go on the phone's bar (Settings can't). */
export const barChoices = (items: readonly AdminNavItem[]) =>
  items.filter((i) => i.group !== 'settings');

/**
 * The nav items a staff member may open (`can` from useAdminWorkspace), without those `isOff`
 * hides (a feature the package doesn't have: adminPlan › offFeature).
 */
export const navFor = (
  can: (...permissions: StaffPermission[]) => boolean,
  isOff: (id: AdminNavId) => boolean = () => false,
): AdminNavItem[] =>
  ADMIN_NAV.filter((item) => !isOff(item.id) && (!item.needs || can(...item.needs)));

/**
 * Where a staff member starts at a branch, from what they may do there: the floor's home, else the
 * kitchen, else the first page of the nav they can open. Undefined: nothing there is theirs.
 */
export function landingFor(can: (...permissions: StaffPermission[]) => boolean) {
  const open = navFor(can);
  return (
    open.find((item) => item.id === 'home') ??
    open.find((item) => item.id === 'kitchen') ??
    // Their own page rather than the list of reports (which never comes alone).
    open.find((item) => item.id !== 'reports')
  )?.href;
}

/** The first page of the admin shell (not the kitchen's) they can open: the kitchen's way back. */
export const adminHomeFor = (can: (...permissions: StaffPermission[]) => boolean) =>
  navFor(can).find((item) => item.id !== 'kitchen' && item.id !== 'reports')?.href;

/** The pages a permission opens (its nav items): what the role form says it gives. */
export const pagesOf = (permission: StaffPermission): AdminNavId[] =>
  ADMIN_NAV.filter((item) => item.needs?.includes(permission)).map((item) => item.id);

/** "/admin/dashboard/orders/ready" and "/admin/dashboard/orders/ready/" alike. */
const withSlash = (path: string) => `${path.replace(/\/+$/, '')}/`;

/**
 * The nav item a pathname belongs to: its own page or a page under it (Orders for
 * /admin/dashboard/orders/ready/); Home only for the dashboard itself. Undefined elsewhere.
 */
export function activeNavId(pathname: string): AdminNavId | undefined {
  const path = withSlash(pathname);
  if (path === ADMIN_PATHS.dashboard) return 'home';
  return ADMIN_NAV.find((item) => item.id !== 'home' && path.startsWith(item.href))?.id;
}

/**
 * What a pathname's page needs (any of): its nav item's, and Table QR codes the floor plan's
 * (they're printed from the tables the plan sets up). Undefined: anyone at the branch.
 */
export function pageNeeds(pathname: string): readonly StaffPermission[] | undefined {
  if (withSlash(pathname).startsWith(qrCodesPath())) return ['tables.manage'];
  const id = activeNavId(pathname);
  return ADMIN_NAV.find((item) => item.id === id)?.needs;
}

/** Where the waiter home's counters lead. */
export const ADMIN_LINKS = {
  requests: section('requests'),
  tables: section('tables'),
  reservations: section('reservations'),
  menu: section('menu'),
  reservationHistory: `${section('reservations')}history/`,
  /** Reservations with its Booking rules open. */
  bookingRules: `${section('reservations')}?rules=1`,
  readyOrders: `${section('orders')}ready/`,
  unpaidOrders: `${section('orders')}unpaid/`,
  settings: section('settings'),
  cash: section('cash'),
  expenses: section('expenses'),
  supplierPayments: `${section('purchasing')}?tab=payments`,
  /** Purchases with its Settings open. */
  purchaseSettings: `${section('purchasing')}?settings=1`,
  rota: section('team'),
  attendance: `${section('team')}attendance/`,
  audit: section('audit'),
  refunds: section('refunds'),
  invoices: `${section('payments')}invoices/`,
  requestHistory: `${section('requests')}history/`,
  cashHistory: `${section('cash')}?tab=history`,
  teamRequests: `${section('team')}requests/`,
} as const;

/** A settings page: /admin/dashboard/settings/floor-plan/. */
export const settingsPath = (page: string) => `${ADMIN_LINKS.settings}${page}/`;

/** The Reservations page on a day (?day=2026-10-17); today without one. */
export const reservationsPath = (day?: string) =>
  day ? `${ADMIN_LINKS.reservations}?day=${encodeURIComponent(day)}` : ADMIN_LINKS.reservations;

/** Reservations › History on the days picked (?from=&to=); the last 30 days without them. */
export const reservationHistoryPath = (range?: DayRange) =>
  range
    ? `${ADMIN_LINKS.reservationHistory}?from=${range.from}&to=${range.to}`
    : ADMIN_LINKS.reservationHistory;

/** Every table's QR code, to print. */
export const qrCodesPath = () => `${ADMIN_LINKS.tables}qr/`;

/**
 * A table's page: /admin/dashboard/tables/view/?table=5. One page for every table (it reads the
 * number), so tables added in Settings › Floor plan open without a new build.
 */
export const tablePath = (table: number) => `${ADMIN_LINKS.tables}view/?table=${table}`;

/** A table's order history: /admin/dashboard/tables/history/?table=5 (and the days picked). */
export const tableHistoryPath = (table: number, range?: DayRange) =>
  `${ADMIN_LINKS.tables}history/?table=${table}${range ? `&from=${range.from}&to=${range.to}` : ''}`;

/** The floor plan open on an area: /admin/dashboard/tables/?floor=first. */
export const floorPath = (floorId: string) =>
  `${ADMIN_LINKS.tables}?floor=${encodeURIComponent(floorId)}`;

/**
 * An Orders view on the Orders page (?view=), today's orders only (earlier days are in Orders ›
 * History). The home's counters link to the ready/ and unpaid/ pages, which open on those views.
 */
export function ordersPath(view: OrderView): string {
  return view === 'active' ? section('orders') : `${section('orders')}?view=${view}`;
}

/** The Orders page with one of today's orders open (?order=BLR-014). */
export const orderPath = (id: string) => `${section('orders')}?order=${encodeURIComponent(id)}`;

/** Orders › History: the days picked (none: the last 7 days), and a status to show. */
export function orderHistoryPath(days?: DayRange, status: OrderHistoryStatus = 'all'): string {
  const search = new URLSearchParams();
  if (days) {
    search.set('from', days.from);
    search.set('to', days.to);
  }
  if (status !== 'all') search.set('status', status);
  const query = search.toString();
  const base = `${section('orders')}history/`;
  return query ? `${base}?${query}` : base;
}

/**
 * The Payments page on a view (To collect is the page itself, the others ?view=), on today or
 * on the days given (?from=&to=).
 */
/** Sales: the days picked (none: the last 7 days), this branch or every branch side by side. */
export function salesPath(days?: DayRange, view: 'branch' | 'branches' = 'branch'): string {
  const search = new URLSearchParams();
  if (days) {
    search.set('from', days.from);
    search.set('to', days.to);
  }
  if (view === 'branches') search.set('view', 'branches');
  const query = search.toString();
  return query ? `${section('sales')}?${query}` : section('sales');
}

/** The Kitchen report on today so far. */
export const kitchenTodayPath = () => `${section('kitchen-times')}?view=today`;

/** The Kitchen report on the days picked (none: the last 7 days), whole tickets or one station's part. */
export function kitchenTimesPath(days?: DayRange, station?: string): string {
  const search = new URLSearchParams(days ? { from: days.from, to: days.to } : {});
  if (station) search.set('station', station);
  const query = search.toString();
  return query ? `${section('kitchen-times')}?${query}` : section('kitchen-times');
}

/** Profit & loss on the days picked (none: last month), food counted as suggested or as chosen. */
export function profitLossPath(days?: DayRange, food?: FoodBasis): string {
  const search = new URLSearchParams(days ? { from: days.from, to: days.to } : {});
  if (food) search.set('food', food);
  const query = search.toString();
  return query ? `${section('profit-loss')}?${query}` : section('profit-loss');
}

/** Stock open on one of its tabs. */
export const stockTabPath = (tab: 'today' | 'stock' | 'recipes'): string =>
  tab === 'today' ? section('inventory') : `${section('inventory')}?tab=${tab}`;

/** Stock › Reports open on one of its reports, for the days picked. */
export const stockReportPath = (
  report: 'usage' | 'ledger' | 'wastage' | 'dashboard',
  days?: DayRange,
): string => {
  const path = `${section('inventory')}?tab=reports&report=${report}`;
  return days ? `${path}&from=${days.from}&to=${days.to}` : path;
};

/** Purchases › Deliveries on the days picked. */
export const deliveriesPath = (days?: DayRange): string => {
  const path = `${section('purchasing')}?tab=receipts`;
  return days ? `${path}&from=${days.from}&to=${days.to}` : path;
};

/** Expenses on the days picked (none: this month). */
export const expensesPath = (days?: DayRange): string =>
  days ? `${ADMIN_LINKS.expenses}?from=${days.from}&to=${days.to}` : ADMIN_LINKS.expenses;

/** Payments › History: the days picked (none: the last 7 days). */
export function paymentHistoryPath(
  days?: DayRange,
  view: 'transactions' | 'refunds' = 'transactions',
): string {
  const search = new URLSearchParams();
  if (days) {
    search.set('from', days.from);
    search.set('to', days.to);
  }
  if (view !== 'transactions') search.set('view', view);
  const query = search.toString();
  const base = `${section('payments')}history/`;
  return query ? `${base}?${query}` : base;
}

export function paymentsPath(view: PaymentsView = 'collect', days?: DayRange): string {
  const search = new URLSearchParams();
  if (view !== 'collect') search.set('view', view);
  if (days) {
    search.set('from', days.from);
    search.set('to', days.to);
  }
  const query = search.toString();
  return query ? `${section('payments')}?${query}` : section('payments');
}
