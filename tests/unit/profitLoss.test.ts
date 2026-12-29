import { describe, expect, it } from 'vitest';
import type { ProfitLossReport } from '@/api/contracts';
import {
  foodCompares,
  monthSteps,
  monthsBefore,
  periodName,
  profitChecks,
  profitLines,
  wholeMonths,
} from '@/lib/profitLoss';
import { salesPresets } from '@/lib/salesReport';

/*
 * Profit & loss's own rules: which months it compares and steps through (in both calendars), the
 * statement's lines and what they add up to, and what it says to check first.
 */

const KARTIK = { from: '2026-10-18', to: '2026-11-16' };
const MANGSIR = { from: '2026-11-17', to: '2026-12-15' };
const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };
const TODAY = '2026-12-24';
const ad = { today: TODAY, first: '2024-12-24', calendar: 'ad' as const };
const bs = { ...ad, calendar: 'bs' as const };

type Food = NonNullable<ProfitLossReport['food']>;
const INCOME: ProfitLossReport['income'] = {
  netSales: 0,
  serviceCharge: 0,
  deliveryFees: 0,
  roundOff: 0,
  other: 0,
  refunds: 0,
  waived: 0,
  advancesKept: 0,
  total: 0,
};
const CHECKS: ProfitLossReport['checks'] = {
  unpaid: { count: 0, amount: 0 },
  paidOut: { count: 0, amount: 0 },
  drawerDifference: 0,
  unpricedDeliveries: 0,
  dishesWithoutRecipe: 0,
  ingredientsWithoutCost: 0,
};
const food = (over: Partial<Food> = {}): Food => ({
  basis: 'bought',
  suggested: 'bought',
  recipeCoverBp: 0,
  targetBp: 3500,
  lines: [
    { key: 'delivered', amount: 40_000 },
    { key: 'returned', amount: -1000 },
    { key: 'moved', amount: 0 },
    { key: 'tax', amount: 0 },
    { key: 'extras', amount: 0 },
  ],
  total: 39_000,
  recorded: true,
  ...over,
});
/** Rs 1,00,000 in (dishes and service charge, less refunds), 39,000 food, 50,000 running. */
const report = (over: Partial<ProfitLossReport> = {}): ProfitLossReport => ({
  ...MANGSIR,
  unfinished: false,
  income: { ...INCOME, netSales: 92_000, serviceCharge: 9200, refunds: 1200, total: 100_000 },
  food: food(),
  running: {
    categories: [
      { id: 'rent', name: 'Rent', amount: 45_000 },
      { id: 'power', name: 'Electricity', amount: 5000 },
    ],
    total: 50_000,
    recorded: true,
  },
  missing: [],
  grossProfit: 61_000,
  netProfit: 11_000,
  taxClaimed: false,
  checks: CHECKS,
  generatedAt: '2026-12-24T05:00:00Z',
  ...over,
});
const keys = (list: readonly { key: string }[]) => list.map((item) => item.key);

describe('the months', () => {
  it('knows whole months in both calendars, short and long', () => {
    expect(wholeMonths(NOVEMBER, 'ad')).toBe(1);
    expect(wholeMonths({ from: '2024-02-01', to: '2024-02-29' }, 'ad')).toBe(1);
    expect(wholeMonths({ from: '2026-01-01', to: '2026-12-31' }, 'ad')).toBe(12);
    expect(wholeMonths({ from: '2026-11-01', to: '2026-11-29' }, 'ad')).toBe(0);
    expect(wholeMonths({ from: '2026-11-02', to: '2026-11-30' }, 'ad')).toBe(0);
    expect(wholeMonths(KARTIK, 'bs')).toBe(1);
    expect(wholeMonths({ from: KARTIK.from, to: MANGSIR.to }, 'bs')).toBe(2);
    // An English month isn't a Nepali one.
    expect(wholeMonths(NOVEMBER, 'bs')).toBe(0);
    expect(wholeMonths(KARTIK, 'ad')).toBe(0);
  });

  it('counts a Nepali month of 32 days and a whole fiscal year', () => {
    // Asar 2083: 15 June to 16 July 2026.
    const asar = { from: '2026-06-15', to: '2026-07-16' };
    expect(wholeMonths(asar, 'bs')).toBe(1);
    expect(periodName(asar, 'bs')).toBe('Asar 2083');
    // From the first of Shrawan to the last of Asar.
    expect(wholeMonths({ from: '2025-07-17', to: asar.to }, 'bs')).toBe(12);
  });

  it('compares with as many months just before, however long they are', () => {
    expect(monthsBefore(MANGSIR, bs)).toEqual(KARTIK);
    expect(monthsBefore(NOVEMBER, ad)).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(monthsBefore({ from: '2026-09-01', to: '2026-11-30' }, ad)).toEqual({
      from: '2026-06-01',
      to: '2026-08-31',
    });
  });

  it('compares nothing still running, not whole, or further back than it reads', () => {
    expect(monthsBefore({ from: '2026-12-01', to: TODAY }, ad)).toBeNull();
    // The month's last day, while it's still that day.
    expect(monthsBefore(NOVEMBER, { ...ad, today: '2026-11-30' })).toBeNull();
    expect(monthsBefore({ from: '2026-11-02', to: '2026-11-20' }, ad)).toBeNull();
    expect(monthsBefore(NOVEMBER, { ...ad, first: '2026-10-02' })).toBeNull();
    expect(monthsBefore(NOVEMBER, { ...ad, first: '2026-10-01' })).not.toBeNull();
  });

  it('steps a month at a time, up to today, and not from other days', () => {
    expect(monthSteps(MANGSIR, bs)).toEqual({
      before: KARTIK,
      after: { from: '2026-12-16', to: TODAY },
    });
    expect(monthSteps({ from: '2026-12-16', to: TODAY }, bs)).toEqual({ before: MANGSIR });
    expect(monthSteps(NOVEMBER, { ...ad, first: '2026-11-01' })).toEqual({
      after: { from: '2026-12-01', to: TODAY },
    });
    expect(monthSteps({ from: '2026-09-01', to: '2026-11-30' }, ad)).toEqual({});
    expect(monthSteps({ from: '2026-12-01', to: '2026-12-20' }, ad)).toEqual({});
  });

  it('steps back and forth through every month of two years to where it began', () => {
    for (const limits of [ad, bs]) {
      const last = salesPresets(TODAY, undefined, limits.calendar).find(
        (p) => p.key === 'lastMonth',
      )!.range;
      let at = last;
      let steps = 0;
      for (let back = monthSteps(at, limits).before; back; back = monthSteps(at, limits).before) {
        expect(wholeMonths(back, limits.calendar)).toBe(1);
        expect(monthsBefore(at, limits)).toEqual(back);
        expect(monthSteps(back, limits).after).toEqual(at);
        at = back;
        steps += 1;
      }
      expect(at.from >= limits.first).toBe(true);
      expect(steps).toBeGreaterThanOrEqual(22);
    }
  });

  it('names a whole month, and writes other days in full', () => {
    expect(periodName(MANGSIR, 'bs')).toBe('Mangsir 2083');
    expect(periodName(NOVEMBER, 'ad')).toBe('November 2026');
    expect(periodName({ from: '2026-11-02', to: '2026-11-20' }, 'ad')).toMatch(/2.*20 Nov 2026/);
  });
});

describe('the statement', () => {
  it('adds up: every line to its total, and the totals to what is left', () => {
    const lines = profitLines(report());
    expect(lines.map((l) => [l.key, l.name ?? '', l.now, l.share])).toEqual([
      ['netSales', '', 92_000, 92],
      ['serviceCharge', '', 9200, 9.2],
      ['refunds', '', -1200, -1.2],
      ['incomeTotal', '', 100_000, 100],
      ['delivered', '', -40_000, 40],
      // What went back to suppliers lowers the cost.
      ['returned', '', 1000, -1],
      ['foodTotal', '', -39_000, 39],
      ['grossProfit', '', 61_000, 61],
      ['category', 'Rent', -45_000, 45],
      ['category', 'Electricity', -5000, 5],
      ['runningTotal', '', -50_000, 50],
      ['netProfit', '', 11_000, 11],
    ]);
    const now = (key: string) => lines.find((l) => l.key === key)?.now ?? 0;
    const between = (from: string, to: string) =>
      lines
        .slice(
          from ? lines.findIndex((l) => l.key === from) + 1 : 0,
          lines.findIndex((l) => l.key === to),
        )
        .reduce((sum, l) => sum + (l.now ?? 0), 0);
    expect(between('', 'incomeTotal')).toBe(now('incomeTotal'));
    expect(between('incomeTotal', 'foodTotal')).toBe(now('foodTotal'));
    expect(between('grossProfit', 'runningTotal')).toBe(now('runningTotal'));
    expect(now('incomeTotal') + now('foodTotal')).toBe(now('grossProfit'));
    expect(now('grossProfit') + now('runningTotal')).toBe(now('netProfit'));
  });

  it('shows a line either month had, with nothing in the other', () => {
    const before = report({
      ...KARTIK,
      income: { ...INCOME, netSales: 80_000, deliveryFees: 500, total: 80_500 },
      running: {
        categories: [
          { id: 'pay', name: 'Salaries', amount: 30_000 },
          { id: 'rent', name: 'Rent', amount: 45_000 },
        ],
        total: 75_000,
        recorded: true,
      },
    });
    const lines = profitLines(report(), before);
    const row = (id: string) => {
      const line = lines.find((l) => l.id === id);
      return line && [line.now, line.before];
    };
    expect(row('deliveryFees')).toEqual([0, 500]);
    expect(row('category-rent')).toEqual([-45_000, -45_000]);
    expect(row('category-power')).toEqual([-5000, 0]);
    expect(row('category-pay')).toEqual([0, -30_000]);
    // Nothing in either: left out.
    expect(row('waived')).toBeUndefined();
    expect(lines.some((l) => Object.is(l.now, -0) || Object.is(l.before, -0))).toBe(false);
  });

  it('gives no figure for a cost nobody recorded, nor for the profit it holds back', () => {
    const lines = profitLines(
      report({
        food: food({ recorded: false, lines: [], total: 0 }),
        running: { categories: [], total: 0, recorded: false },
        missing: ['food', 'running'],
        grossProfit: null,
        netProfit: null,
      }),
    );
    for (const key of ['foodTotal', 'grossProfit', 'runningTotal', 'netProfit']) {
      expect(lines.find((l) => l.key === key)).toMatchObject({ now: null, share: null });
    }
  });

  it('has no food or gross profit without Stock, and no shares without income', () => {
    expect(keys(profitLines(report({ food: null, grossProfit: null })))).not.toContain('foodTotal');
    const none = profitLines(report({ income: INCOME, netProfit: -89_000, grossProfit: -39_000 }));
    expect(none[0]).toMatchObject({ key: 'netSales', now: 0 });
    expect(none.every((l) => l.share === null)).toBe(true);
  });

  it('compares food used only with months recipes covered too', () => {
    const used = report({ food: food({ basis: 'used', suggested: 'used' }) });
    const patchy = report({ food: food({ basis: 'used', suggested: 'bought' }) });
    expect(foodCompares(used, patchy)).toBe(false);
    expect(foodCompares(used, used)).toBe(true);
    expect(foodCompares(report(), report())).toBe(true);
    const lines = profitLines(used, patchy);
    for (const key of ['delivered', 'foodTotal', 'grossProfit', 'netProfit']) {
      expect(lines.find((l) => l.key === key)?.before).toBeNull();
    }
    // Income and running costs still compare.
    expect(lines.find((l) => l.key === 'incomeTotal')?.before).toBe(100_000);
    expect(lines.find((l) => l.key === 'runningTotal')?.before).toBe(-50_000);
  });
});

describe('check these first', () => {
  it('says nothing when nothing stands out', () => {
    expect(profitChecks(report(), report(KARTIK))).toEqual([]);
  });

  it('puts what holds the profit back first, then the rest in order', () => {
    const list = profitChecks(
      report({
        unfinished: true,
        food: food({ basis: 'used', recorded: false }),
        running: { categories: [], total: 0, recorded: false },
        missing: ['food', 'running'],
        checks: {
          unpaid: { count: 2, amount: 900 },
          paidOut: { count: 1, amount: 300 },
          drawerDifference: -40,
          unpricedDeliveries: 1,
          dishesWithoutRecipe: 3,
          ingredientsWithoutCost: 4,
        },
      }),
    );
    expect(keys(list)).toEqual([
      'noFood',
      'noRunning',
      'unfinished',
      'unpriced',
      'noRecipe',
      'noCost',
      'paidOut',
      'unpaid',
      'drawer',
    ]);
    expect(list.at(-1)).toEqual({ key: 'drawer', amount: -40 });
  });

  it('says when only small drawer costs are recorded, so the profit is not trusted', () => {
    const only = report();
    const list = profitChecks({ ...only, checks: { ...only.checks, onlyDrawerCosts: true } });
    expect(keys(list)).toContain('onlyDrawer');
    expect(keys(profitChecks(only))).not.toContain('onlyDrawer');
  });

  it('names the costs the month before had and this one has not', () => {
    const before = report({
      running: {
        categories: [
          { id: 'pay', name: 'Salaries', amount: 30_000 },
          { id: 'rent', name: 'Rent', amount: 45_000 },
          { id: 'gas', name: 'Gas', amount: 3000 },
        ],
        total: 78_000,
        recorded: true,
      },
    });
    expect(profitChecks(report(), before)).toEqual([
      {
        key: 'absent',
        categories: [
          { name: 'Salaries', amount: 30_000 },
          { name: 'Gas', amount: 3000 },
        ],
      },
    ]);
    // With nothing recorded at all, one message says so.
    const none = report({
      running: { categories: [], total: 0, recorded: false },
      missing: ['running'],
    });
    expect(keys(profitChecks(none, before))).toEqual(['noRunning']);
  });

  it('doubts a food cost under half the target, once the days are over', () => {
    const low = { food: food({ total: 15_000 }) };
    expect(profitChecks(report(low))).toEqual([{ key: 'lowFood', percent: 16, target: 35 }]);
    expect(profitChecks(report({ food: food({ total: 17_000 }) }))).toEqual([]);
    expect(keys(profitChecks(report({ ...low, unfinished: true })))).toEqual(['unfinished']);
    // Recipes that miss part of what was sold are the reason: said beside the way of counting.
    const partly = food({ total: 15_000, basis: 'used', suggested: 'bought' });
    expect(profitChecks(report({ food: partly }))).toEqual([]);
  });

  it('asks about recipes and ingredient costs only where they count', () => {
    const checks = { ...CHECKS, dishesWithoutRecipe: 3, ingredientsWithoutCost: 1 };
    expect(profitChecks(report({ checks }))).toEqual([]);
    const used = food({ basis: 'used', suggested: 'used' });
    expect(keys(profitChecks(report({ checks, food: used })))).toEqual(['noRecipe', 'noCost']);
  });
});
