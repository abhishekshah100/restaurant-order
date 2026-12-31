import type { ContentMap } from './queries';
import type { AnyKey } from './translator';

type Common = ContentMap['common'];
type Group = Record<string, unknown>;

/** The staff screens' words a page carries: part of `common`, in its shape. */
export type StaffCopy = Partial<Common>;

/**
 * The staff screens' part of the `common` copy: every top-level key for the admin, platform and
 * developer-setup screens (about 95% of common.json). The root layout builds every page, guest
 * pages included, so it embeds `common` without these (guestCommon); each staff area adds its own
 * (STAFF_COPY).
 */
export const isStaffCopy = (key: string): boolean => /^(admin|platform|devSetup)/.test(key);

/** `common` without the staff screens' keys: what every page embeds. */
export const guestCommon = <T extends object>(common: T): T =>
  Object.fromEntries(Object.entries(common).filter(([key]) => !isStaffCopy(key))) as T;

/**
 * The staff screens' words, by the part of the app that adds them (getStaffCopy, in its layout or
 * page): a page carries what's given above it and its own, not every screen's. An entry is a whole
 * section, or one group of it where a page needs little of a long one.
 *
 * tests/unit/staffCopy.test.ts follows every page's imports and names the words a page can show
 * but isn't given, and the entries nothing uses.
 */
export const STAFF_COPY = {
  /** Every /admin page: signing in, the lock, the branch picker. */
  signIn: ['adminLogin', 'adminLock', 'adminPin', 'adminIdle', 'adminSelectBranch'],
  /**
   * Every dashboard page: the menu and the top bar, the windows that open over any page (search,
   * an order, collecting, a receipt), and what most pages share (dates, a failed load, limits).
   */
  shell: [
    'adminShell',
    'adminSearch',
    'adminReports',
    'adminOrder',
    'adminOrders',
    'adminOrderPad',
    'adminKnownGuest',
    'adminPayments',
    'adminInvoices',
    'adminTableCollect',
    'adminDashboard',
    'adminDateInput',
    'adminDateRange',
    'adminAudit.bill',
    'adminCash.counter',
    'adminCash.errors',
    'adminCash.open',
    'adminHome.error',
    'adminHome.queue',
    'adminHome.soldOut',
    'adminReservations.count',
    'adminReservations.days',
    'adminReservations.guests',
    'adminReservations.state',
    'adminReservations.table',
    'adminReservations.tables',
    'adminSettings.find',
    'adminSettings.topics',
    'adminTables.seats',
    'platform.limits',
  ],
  home: [
    'adminHome',
    'adminTables',
    'adminReservations',
    'adminMenu.availability',
    'adminMenu.failed',
    'adminMenu.several',
    'adminRequests.bill',
    'adminSettings.rota',
  ],
  tables: ['adminTables', 'adminQr', 'adminReservations', 'adminHome.floor', 'adminRequests.bill'],
  reservations: ['adminReservations', 'adminHome.floor', 'adminTables.detail'],
  requests: ['adminRequests', 'adminTables.detail'],
  cash: ['adminCash'],
  refunds: ['adminRefunds', 'adminSales.periods'],
  expenses: ['adminExpenses'],
  sales: ['adminSales'],
  profitLoss: ['adminProfitLoss', 'adminSales', 'adminSettings.tax'],
  kitchenTimes: ['adminKitchenTimes', 'adminSales'],
  audit: [
    'adminAudit',
    'adminRequests.history',
    'adminSettings.hours',
    'adminSettings.offers',
    'adminSettings.promoCodes',
    'adminTables.detail',
  ],
  menu: ['adminMenu', 'adminInventory'],
  inventory: ['adminInventory', 'adminPurchasing'],
  purchasing: [
    'adminPurchasing',
    'adminInventory',
    'adminExpenses.details',
    'adminExpenses.errors',
    'adminExpenses.methods',
  ],
  team: ['adminTeam', 'adminSettings.rota', 'adminSettings.shifts'],
  settings: [
    'adminSettings',
    'adminLegal',
    'adminQr',
    'adminMenu.editor',
    'adminTables.error',
    'platform.features',
    'platform.status',
  ],
  /** Every kitchen page, beside the kitchen's own copy (content/kitchen). */
  kitchen: [
    'adminShell',
    'adminDateInput',
    'adminHome.rota',
    'adminReservations.count',
    'adminReservations.days',
    'adminSettings.rota',
  ],
  kitchenStock: ['adminInventory', 'adminPurchasing', 'adminMenu', 'adminPayments.proofs'],
  /** The platform console and its Dev setup tab. */
  platform: ['platform', 'devSetup', 'adminLegal', 'adminSettings.tax'],
} as const satisfies Record<string, readonly AnyKey<Common>[]>;

export type StaffCopyPart = keyof typeof STAFF_COPY;

const isGroup = (value: unknown): value is Group =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * `own` with what's `above` it, group by group: a page can add the rest of a section it was given
 * one group of.
 */
export function joinCopy<T extends object>(above: T, own: object): T {
  const joined = { ...above } as Group;
  for (const [key, value] of Object.entries(own)) {
    const given = joined[key];
    joined[key] = isGroup(given) && isGroup(value) ? joinCopy(given, value) : value;
  }
  return joined as T;
}

/** The words of one part of the staff app (STAFF_COPY), out of the whole file. */
export function pickStaffCopy(common: Common, part: StaffCopyPart): StaffCopy {
  return STAFF_COPY[part].reduce<StaffCopy>((picked, path) => {
    const keys = path.split('.');
    const words = keys.reduce<unknown>((node, key) => (node as Group)[key], common);
    const own = keys.reduceRight<unknown>((node, key) => ({ [key]: node }), words);
    return joinCopy(picked, own as Group);
  }, {});
}
