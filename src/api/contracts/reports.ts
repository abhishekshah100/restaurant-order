import type { OrderMode } from '@/types/branch';
import type { Price } from '@/types/menu';

/*
 * `GET /admin/branches/:branchId/reports/sales?from=&to=` (`reports.view`) — Sales, the manager's
 * report: the days' sales (the branch's calendar, up to a year at a time, back two years; the
 * last 7 days without any) beside the span just before, by day, hour, way of ordering and way of
 * paying. Sales count on the day the order was placed, cancelled orders apart; money (ways of
 * paying, refunds) on the day it moved. 400 (a span that doesn't work), 401, 403, 404.
 */

/** A span's sales (the branch's currency). */
export interface SalesFigures {
  /** Orders placed and not cancelled. */
  orders: number;
  /** The dishes at menu prices. */
  itemSales: Price;
  /** Offers, promo codes and staff discounts. */
  discounts: Price;
  /** itemSales less discounts: before service charge and tax. */
  netSales: Price;
  serviceCharge: Price;
  /** Every tax on the bills (GST, VAT). */
  tax: Price;
  /** What the guests were charged: tax, delivery and the round-off in. */
  billed: Price;
  /** billed ÷ orders. */
  averageBill: Price;
  /** Money staff gave back on these days (complaints, goodwill…). */
  refunds: Price;
}

export interface SalesDay {
  /** "2026-11-19". */
  day: string;
  /** Nepal: the day in the Nepali calendar ("2083-08-03"). */
  bs?: string;
  orders: number;
  netSales: Price;
}

export interface SalesHour {
  /** 0–23, the branch's clock. */
  hour: number;
  orders: number;
  netSales: Price;
}

interface SalesByMode {
  mode: OrderMode;
  orders: number;
  netSales: Price;
  billed: Price;
}

interface SalesByMethod {
  method: string;
  channel: 'online' | 'inPerson';
  /** How many payments. */
  count: number;
  amount: Price;
  /** Every refund this way (cancellations too: money that went back). */
  refunds: Price;
}

/** A dish sold in the span: how many and for how much (menu prices, before discounts). */
export interface SalesDish {
  /** The menu's dish; missing for one since removed from the menu for good. */
  slug?: string;
  name: string;
  category: string | null;
  veg: boolean;
  quantity: number;
  sales: Price;
}

/** A dish on the menu that sold least in the span (none at all, perhaps). */
export interface SlowDish {
  slug: string;
  name: string;
  category: string;
  veg: boolean;
  quantity: number;
  /** Added to the menu during the span (it had less time to sell): when, "2026-11-12". */
  addedOn?: string;
}

interface SalesCategory {
  /** Null: dishes no longer on the menu. */
  name: string | null;
  quantity: number;
  sales: Price;
  /** How many of its dishes sold. */
  dishes: number;
}

/** A tax on the bills, as printed (cart › priceSummary.lines[labelKey] with its rate). */
interface TaxTotal {
  labelKey: string;
  rate: string;
  amount: Price;
}

/**
 * The money behind the sales, for the accountant: from the dishes to what was billed (the
 * span's orders), then the money that moved on these days.
 */
export interface MoneySummary {
  itemSales: Price;
  /** Automatic offers (happy hour). */
  offers: Price;
  promoCodes: Price;
  /** Discounts staff gave by hand. */
  staffDiscounts: Price;
  netSales: Price;
  serviceCharge: Price;
  taxes: TaxTotal[];
  deliveryFees: Price;
  roundOff: Price;
  /** Whatever else the bills came to (zero when they add up as above). */
  other: Price;
  billed: Price;
  /** Payments taken on these days (tips apart). */
  received: Price;
  /** Money back on these days, by why: staff's reasons, a cancellation, a changed bill. */
  refundsByReason: { reason: string; count: number; amount: Price }[];
  /** Left off bills when they were settled (no change, a regular). */
  waived: Price;
  /** received less every refund. */
  netReceived: Price;
  /** The dishes staff refunds named on these days. */
  refundsByDish: { name: string; quantity: number; amount: Price }[];
}

/** Advanced: one staff member's work in the span, or the guests' own orders (`id` null). */
export interface SalesStaff {
  id: string | null;
  /** The staff member's name; none for the guests' own orders. */
  name?: string;
  /** Orders they took, and those dishes' sales at menu prices. */
  ordersTaken: number;
  sales: Price;
  /** Payments they collected in person, and the tips on them. */
  payments: number;
  collected: Price;
  tips: Price;
  /** Manual discounts they gave. */
  discounts: Price;
  /** Refunds they gave (not a changed bill's). */
  refunds: number;
  refunded: Price;
  /** Orders or rounds they cancelled, and the dishes' value. */
  cancellations: number;
  cancelledValue: Price;
}

/** Advanced: orders and net sales on one weekday (1 Monday … 7 Sunday) at one hour. */
export interface SalesHeat {
  weekday: number;
  hour: number;
  orders: number;
  netSales: Price;
}

/** Advanced: why orders were cancelled, by whom, and what couldn't be made. */
export interface SalesCancellations {
  count: number;
  value: Price;
  /** outOfStock, guestLeft, kitchenIssue, duplicate, other, or `guest` (the guest's own). */
  byReason: { reason: string; count: number; value: Price }[];
  /** A staff member (`name`), the guest, or `unknown` (a staff member since removed). */
  byWho: { who: 'staff' | 'guest' | 'unknown'; name?: string; count: number; value: Price }[];
  outOfStock: { name: string; quantity: number; value: Price }[];
  /** Food cooked and then cancelled, at cost (Inventory only). */
  wastage?: Price;
}

/** Advanced + Inventory: what each dish cost the kitchen against what it sold for. */
export interface SalesProfit {
  /** The costed portions (stock taken when cooked): their sales, food cost and margin. */
  sales: Price;
  foodCost: Price;
  margin: Price;
  /** foodCost / sales in basis points (null without sales), and the branch's target. */
  foodCostBp: number | null;
  targetBp: number;
  /** Portions sold with no cost known: not cooked yet, or no recipe. */
  uncosted: number;
  wastage: Price;
  /** Dishes with costed portions, best margin first. */
  dishes: {
    slug?: string;
    name: string;
    quantity: number;
    costedQuantity: number;
    sales: Price;
    foodCost: Price;
    margin: Price;
    marginBp: number;
  }[];
  noRecipe: { slug?: string; name: string; quantity: number }[];
}

export interface SalesReport {
  from: string;
  to: string;
  /**
   * The span just before, as long, to compare with. `upTo` ("14:00", the branch's clock) while
   * the days asked for still run: `before` counts its last day only up to then (missing from a
   * server older than ADR-117, which compared whole days).
   */
  previous: { from: string; to: string; upTo?: string };
  totals: SalesFigures;
  before: SalesFigures;
  cancelled: { orders: number; billed: Price };
  /** Every day of the span, quiet ones too, oldest first. */
  days: SalesDay[];
  /** Every hour of the day. */
  hours: SalesHour[];
  byMode: SalesByMode[];
  /** Money that moved on these days, by way of paying, most first. */
  byMethod: SalesByMethod[];
  /** Every dish sold, most sales first. */
  dishes: SalesDish[];
  /** Up to 8 dishes on the menu that sold least, fewest first. */
  slowDishes: SlowDish[];
  /** Menu categories by sales, most first. */
  categories: SalesCategory[];
  money: MoneySummary;
  /**
   * The advanced report's insights (empty on a basic one; missing from a server older than
   * 2026-12-02): each staff member's work, the busiest weekday × hour, cancellations in detail,
   * and profit per dish (with Inventory; null otherwise).
   */
  staff?: SalesStaff[];
  heatmap?: SalesHeat[];
  cancellations?: SalesCancellations;
  profit?: SalesProfit | null;
  /** ISO. */
  generatedAt: string;
}

/**
 * `GET /admin/branches/:branchId/reports/sales/branches?from=&to=` (`reports.view` here) — the
 * restaurant's branches side by side, each where the staff member sees reports: its figures in
 * its own calendar and currency (never added to another's), against the span before, and its
 * best seller.
 */
export interface BranchSales {
  id: string;
  name: string;
  shortName: string;
  country: string;
  /** How it writes money: its own currency. */
  money: {
    locale: string;
    localeFallback: string | null;
    code: string;
    symbol: string;
    minorUnit: number;
  };
  totals: SalesFigures;
  before: SalesFigures;
  /** `before` stops at this time on its own clock ("14:15"), while its day still runs. */
  beforeUpTo?: string;
  topDish: { name: string; quantity: number; sales: Price } | null;
}

export interface BranchSalesReport {
  from: string;
  to: string;
  previous: { from: string; to: string; upTo?: string };
  /** By name. */
  branches: BranchSales[];
  /** ISO. */
  generatedAt: string;
}
