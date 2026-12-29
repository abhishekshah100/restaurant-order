import type { Price } from '@/types/menu';

/*
 * `GET /admin/branches/:branchId/reports/profit-loss?from=&to=&food=` (`profit.view`, plan feature
 * `expenses`) — Reports › Profit & loss: what the branch earned on some days (its own calendar, up
 * to a year at a time, back two years, within the package's History days; the last 30 days without
 * any), what food and running costs took, and what was left. One span a request: the page asks
 * again for the month before. It only reads. 400 (a span that doesn't work), 401, 403, 404.
 * Mirrors restaurant-backend › src/modules/profit-loss/profit-loss.types.ts.
 */

/**
 * How food cost is counted: `used`, what the stock ledger says was cooked, thrown away or went
 * missing; `bought`, what came from suppliers less what went back.
 */
export type FoodBasis = 'used' | 'bought';

export interface ProfitLossQuery {
  from: string;
  to: string;
  /** Left out: the basis the days' records support. */
  food?: FoodBasis;
}

export type FoodLineKey =
  // Food used.
  | 'cooked'
  | 'wasted'
  | 'missing'
  // Food bought: `moved` is stock from the restaurant's other branches, less what went to them.
  | 'delivered'
  | 'returned'
  | 'moved'
  // Either way, as stock prices never have them in: tax on deliveries (where it's a cost), and
  // what suppliers' bills add to their lines.
  | 'tax'
  | 'extras';

export interface ProfitLossReport {
  from: string;
  to: string;
  /** The days end today: more can still come in. */
  unfinished: boolean;
  income: {
    /** The dishes at menu prices less discounts, as Sales has it. */
    netSales: Price;
    serviceCharge: Price;
    deliveryFees: Price;
    roundOff: Price;
    /** What older bills charged beyond that, with no breakdown kept. */
    other: Price;
    /** Given back on bills that stand, without the tax in it: taken off. */
    refunds: Price;
    /** Left off bills to settle them: taken off. */
    waived: Price;
    /** Booking advances kept. */
    advancesKept: Price;
    total: Price;
  };
  /** Null without Inventory: food is then only what Expenses has. */
  food: {
    basis: FoodBasis;
    /** What the days' own records support: `used` when recipes cover nearly all that was sold. */
    suggested: FoodBasis;
    /** The share of dish sales whose stock was recorded as cooked (basis points); null: no sales. */
    recipeCoverBp: number | null;
    /** The branch's food cost target, as a share of dish sales (basis points). */
    targetBp: number;
    /** Every line of the basis, in order; what lowers the cost is negative. */
    lines: { key: FoodLineKey; amount: Price }[];
    total: Price;
    /** False: nothing was recorded to count it from. */
    recorded: boolean;
  } | null;
  /** Expenses by category, largest first (without their tax where the branch claims it back). */
  running: {
    categories: { id: string; name: string; amount: Price }[];
    total: Price;
    recorded: boolean;
  };
  /** The costs nothing was recorded for: no profit is worked out without them. */
  missing: ('food' | 'running')[];
  /** Income less food; null without Inventory or while food is missing. */
  grossProfit: Price | null;
  /** Income less every cost (a loss is negative); null while anything is missing. */
  netProfit: Price | null;
  /** Tax on costs is left out: the branch claims it back. */
  taxClaimed: boolean;
  /** What could make the figures wrong. */
  checks: {
    /** Bills counted as income that aren't paid yet, and what's due on them. */
    unpaid: { count: number; amount: Price };
    /** Cash staff paid out of the drawer for supplies or other reasons: in no cost here. */
    paidOut: { count: number; amount: Price };
    /** Every running cost was paid from the cash drawer: the big bills may be missing. */
    onlyDrawerCosts?: boolean;
    /** What closed drawers held against what they should have (short: negative). */
    drawerDifference: Price;
    /** Deliveries with a price still to confirm. */
    unpricedDeliveries: number;
    /** Dishes sold with no recipe. */
    dishesWithoutRecipe: number;
    /** Ingredients used while they had no cost. */
    ingredientsWithoutCost: number;
  };
  /** ISO. */
  generatedAt: string;
}
