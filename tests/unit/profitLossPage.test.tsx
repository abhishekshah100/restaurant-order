import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { ProfitLossQuery, ProfitLossReport } from '@/api/contracts';
import { ProfitLossPage } from '@/components/admin/profitLoss/ProfitLossPage';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { Branch } from '@/types/branch';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Reports › Profit & loss: opens on last month against the one before, in the branch's calendar;
 * the figures, the statement and its links (only to pages the staff member may open), what to
 * check, the other way of counting food, and the Excel file.
 */

type Answer = {
  data?: ProfitLossReport;
  isPlaceholderData?: boolean;
  isError?: boolean;
  error?: unknown;
};
const asked = vi.fn();
const replace = vi.fn();
const saved = vi.fn();
let answer: (query: ProfitLossQuery) => Answer;

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useProfitLoss: (branchId: string | undefined, query: ProfitLossQuery | undefined) => {
    if (branchId && query) asked(query);
    return {
      isPlaceholderData: false,
      isError: false,
      refetch: vi.fn(),
      ...(branchId && query ? answer(query) : {}),
    };
  },
}));
vi.mock('@/lib/xlsx', async (original) => ({
  ...(await original<object>()),
  toXlsxBook: (sheets: unknown) => sheets,
  downloadXlsx: (...args: unknown[]) => saved(...args),
}));

const CHECKS: ProfitLossReport['checks'] = {
  unpaid: { count: 0, amount: 0 },
  paidOut: { count: 0, amount: 0 },
  drawerDifference: 0,
  unpricedDeliveries: 0,
  dishesWithoutRecipe: 0,
  ingredientsWithoutCost: 0,
};
const report = (
  { from, to, food }: ProfitLossQuery,
  over: Partial<ProfitLossReport> = {},
): ProfitLossReport => ({
  from,
  to,
  unfinished: false,
  income: {
    netSales: 100_000,
    serviceCharge: 0,
    deliveryFees: 0,
    roundOff: 0,
    other: 0,
    refunds: 0,
    waived: 0,
    advancesKept: 0,
    total: 100_000,
  },
  food: {
    basis: food ?? 'bought',
    suggested: 'bought',
    recipeCoverBp: 9490,
    targetBp: 3500,
    lines: [{ key: food === 'used' ? 'cooked' : 'delivered', amount: 40_000.5 }],
    total: 40_000.5,
    recorded: true,
  },
  running: {
    categories: [{ id: 'rent', name: 'Rent', amount: 45_000 }],
    total: 45_000,
    recorded: true,
  },
  missing: [],
  grossProfit: 59_999.5,
  netProfit: 14_999.5,
  taxClaimed: false,
  checks: CHECKS,
  generatedAt: '2026-12-24T05:00:00Z',
  ...over,
});

const NOVEMBER = { from: '2026-11-01', to: '2026-11-30' };
const OCTOBER = { from: '2026-10-01', to: '2026-10-31' };
const region = testBranch();
const OWNER = [
  'profit.view',
  'reports.view',
  'expenses.manage',
  'purchase.manage',
  'inventory.view',
  'cash.manage',
  'orders.view',
];

async function show(permissions = OWNER, over: { plan?: object; region?: Partial<Branch> } = {}) {
  const at = { ...region, ...over.region } as Branch;
  const branch = {
    id: at.id,
    name: at.name,
    shortName: at.shortName,
    permissions,
    plan: over.plan,
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={at} canSwitch={false}>
          <ProfitLossPage />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
  await act(async () => {});
}
const row = (name: RegExp) =>
  within(screen.getByRole('row', { name }))
    .getAllByRole('cell')
    .map((c) => c.textContent);
/** The box under the page's title: the days shown, or the ones they're compared with. */
const box = (label: string) => screen.getByText(label).parentElement?.textContent;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T06:00:00Z'), toFake: ['Date'] });
  window.history.replaceState(null, '', '/admin/dashboard/profit-loss/');
  asked.mockReset();
  replace.mockReset();
  saved.mockReset();
  answer = (query) => ({ data: report(query) });
});

describe('the Profit & loss page', () => {
  it('opens on last month, then asks for the month before counted the same way', async () => {
    await show();
    expect(asked.mock.calls.map(([query]) => query)).toEqual(
      expect.arrayContaining([
        { ...NOVEMBER, food: undefined },
        { ...OCTOBER, food: 'bought' },
      ]),
    );
    expect(box('Showing')).toContain('November 2026');
    expect(box('Compared with')).toContain('October 2026');
    // One line has paisa, so every amount has them; costs with a minus.
    expect(row(/^Dishes sold/)[0]).toMatch(/1,00,000\.00$/);
    expect(row(/^Rent/)[0]).toMatch(/^−.*45,000\.00$/);
    expect(row(/^Net profit/)).toEqual([
      expect.stringMatching(/14,999\.50$/),
      '15.0%',
      expect.stringMatching(/14,999\.50$/),
    ]);
  });

  it('opens on the last Nepali month where the branch shows the Nepali calendar', async () => {
    await show(OWNER, { region: { calendar: 'bs', timezone: 'Asia/Kathmandu' } });
    expect(box('Showing')).toContain('Mangsir 2083');
    expect(box('Compared with')).toContain('Kartik 2083');
    expect(asked).toHaveBeenCalledWith({
      from: '2026-11-17',
      to: '2026-12-15',
      food: undefined,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Show the month before' }));
    expect(replace).toHaveBeenCalledWith(
      '/admin/dashboard/profit-loss/?from=2026-10-18&to=2026-11-16',
      { scroll: false },
    );
  });

  it('keeps to the package: this month, when last month is further back than its history', async () => {
    answer = (query) => ({ data: report(query, { unfinished: true }) });
    await show(OWNER, { plan: { limits: { reportDays: 30 }, usage: {} } });
    expect(box('Showing')).toContain('still running');
    expect(asked.mock.calls.every(([q]) => q.from === '2026-12-01')).toBe(true);
    expect(screen.queryByText('Compared with')).toBeNull();
    expect(screen.getByText(/rent and salaries may not be in yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Last month' })).toBeNull();
  });

  it('links each line to its page, on the same days', async () => {
    await show();
    // (The link drops the slash before "?" here, not in the built site.)
    const href = (name: RegExp) =>
      screen.getByRole('link', { name }).getAttribute('href')?.replace('/?', '?');
    expect(href(/^Rent/)).toBe('/admin/dashboard/expenses?from=2026-11-01&to=2026-11-30');
    expect(href(/^Deliveries/)).toBe(
      '/admin/dashboard/purchasing?tab=receipts&from=2026-11-01&to=2026-11-30',
    );
  });

  it('has nothing to tap for someone who may only see this page', async () => {
    await show(['profit.view']);
    const table = screen.getByRole('table');
    expect(within(table).queryAllByRole('link')).toEqual([]);
    expect(screen.queryByText(/Tap a line/)).toBeNull();
  });

  it('gives no profit while a cost is missing, and says which', async () => {
    answer = (query) => ({
      data: report(query, {
        running: { categories: [], total: 0, recorded: false },
        missing: ['running'],
        netProfit: null,
      }),
    });
    await show();
    expect(screen.getAllByText('No figure yet').length).toBe(2);
    expect(
      screen.getByText('It shows once running costs are recorded for these days.'),
    ).toBeTruthy();
    const checks = screen.getByRole('region', { name: 'Check these first' });
    expect(within(checks).getByText('No running costs recorded')).toBeTruthy();
    expect(within(checks).getByRole('link', { name: 'Open Expenses' })).toBeTruthy();
  });

  it('says a loss as one', async () => {
    answer = (query) => ({ data: report(query, { netProfit: -5000 }) });
    await show();
    expect(screen.getByRole('heading', { name: 'Net loss' })).toBeTruthy();
    expect(row(/^Net loss/)[0]).toMatch(/^−.*5,000/);
  });

  it('names the other way of counting food, and keeps only a choice in the address', async () => {
    await show();
    // 94.9%: not yet the 95% it takes.
    expect(screen.getByText(/Recipes cover 94% of what you sold/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Food used' }));
    expect(replace).toHaveBeenLastCalledWith(
      '/admin/dashboard/profit-loss/?from=2026-11-01&to=2026-11-30&food=used',
      { scroll: false },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Food bought' }));
    expect(replace).toHaveBeenLastCalledWith(
      '/admin/dashboard/profit-loss/?from=2026-11-01&to=2026-11-30',
      { scroll: false },
    );
  });

  it('shows the month alone when the one before could not be read, and never waits for it', async () => {
    answer = (query) =>
      query.from === NOVEMBER.from
        ? { data: report(query) }
        : { isError: true, error: new Error('offline') };
    await show();
    expect(screen.getByText(/We couldn.t load October 2026 to compare with/)).toBeTruthy();
    expect(screen.queryByText('Compared with')).toBeNull();
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
    expect(screen.getByRole('button', { name: /Excel/ })).toHaveProperty('disabled', false);
  });

  it('keeps the place of the month before while it loads, and waits to print or save', async () => {
    answer = (query) =>
      query.from === NOVEMBER.from
        ? { data: report(query) }
        : { data: report({ from: '2026-09-01', to: '2026-09-30' }), isPlaceholderData: true };
    await show();
    // Never another month's figures under October's name.
    expect(row(/^Net profit/)[2]).toBe('…');
    for (const name of [/Excel/, /PDF/, /Print/]) {
      expect(screen.getByRole('button', { name })).toHaveProperty('disabled', true);
    }
  });

  it('says a refusal by the package, not "try again"', async () => {
    window.history.replaceState(null, '', '?from=2026-01-01&to=2026-01-31');
    answer = () => ({
      isError: true,
      error: new ApiError(403, 'profit-loss', {
        error: 'plan_limit',
        limit: 'reportDays',
        max: 90,
      }),
    });
    await show();
    expect(screen.getByText(/90 days/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('saves what the page says, amounts as numbers', async () => {
    answer = (query) => ({
      data: report(query, { checks: { ...CHECKS, unpaid: { count: 2, amount: 900 } } }),
    });
    await show();
    fireEvent.click(screen.getByRole('button', { name: /Excel/ }));
    const [sheets, name] = saved.mock.calls[0] as [
      { name: string; columns: string[]; rows: (string | number)[][] }[],
      string,
    ];
    expect(name).toMatch(/Profit and loss 2026-11-01 to 2026-11-30\.xlsx$/);
    expect(sheets.map((s) => s.name)).toEqual(['Report', 'Profit and loss', 'Check these first']);
    expect(sheets[1]?.columns).toEqual(['Line', 'November 2026', '% of income', 'October 2026']);
    expect(sheets[1]?.rows).toEqual([
      ['Dishes sold, after discounts', 100_000, 100, 100_000],
      ['Total income', 100_000, 100, 100_000],
      ['Deliveries from suppliers', -40_000.5, 40, -40_000.5],
      ['Food cost', -40_000.5, 40, -40_000.5],
      ['Gross profit', 59_999.5, 60, 59_999.5],
      ['Rent', -45_000, 45, -45_000],
      ['Running costs', -45_000, 45, -45_000],
      ['Net profit', 14_999.5, 15, 14_999.5],
    ]);
    expect(sheets[2]?.rows[0]?.[0]).toBe("2 bills aren't paid yet");
  });
});
