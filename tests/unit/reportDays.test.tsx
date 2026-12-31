import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { SalesFigures, SalesReport } from '@/api/contracts';
import { KitchenTimesPage } from '@/components/admin/kitchenTimes/KitchenTimesPage';
import { OrderHistory } from '@/components/admin/orders/OrderHistory';
import { PaymentHistory } from '@/components/admin/payments/PaymentHistory';
import { SalesReportPage } from '@/components/admin/sales/SalesReportPage';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The days a report or a history looks at: the last week without any in the address, the quick
 * spans within the package's history, own days, the days compared with, and what stands in the
 * report's place when it can't be shown. Sales also prints.
 */

const replace = vi.fn();
const refetch = vi.fn();
const asked = vi.fn();
let answer: Record<string, unknown>;
const reply = (...args: unknown[]) => {
  asked(...args);
  return { isError: false, isPlaceholderData: false, isFetching: false, refetch, ...answer };
};

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useSalesReport: (...args: unknown[]) => reply(...args),
  useKitchenReport: (...args: unknown[]) => reply(...args),
  useOrderHistory: (...args: unknown[]) => reply(...args),
  usePaymentHistory: (...args: unknown[]) => reply(...args),
  useBranchOrder: () => ({ data: undefined }),
  useAdminBranches: () => ({ data: [] }),
  useSalesByBranch: () => ({ data: undefined }),
}));

const figures: SalesFigures = {
  orders: 4,
  itemSales: 1000,
  discounts: 0,
  netSales: 1000,
  serviceCharge: 0,
  tax: 0,
  billed: 1000,
  averageBill: 250,
  refunds: 0,
};
const sales: SalesReport = {
  from: '2026-12-18',
  to: '2026-12-24',
  previous: { from: '2026-12-11', to: '2026-12-17' },
  totals: figures,
  before: figures,
  cancelled: { orders: 0, billed: 0 },
  days: [{ day: '2026-12-18', bs: '2083-09-03', orders: 4, netSales: 1000 }],
  hours: [],
  byMode: [],
  byMethod: [],
  dishes: [],
  slowDishes: [],
  categories: [],
  money: {
    itemSales: 1000,
    offers: 0,
    promoCodes: 0,
    staffDiscounts: 0,
    netSales: 1000,
    serviceCharge: 0,
    taxes: [],
    deliveryFees: 0,
    roundOff: 0,
    other: 0,
    billed: 1000,
    received: 1000,
    refundsByReason: [],
    waived: 0,
    netReceived: 1000,
    refundsByDish: [],
  },
  generatedAt: '2026-12-24T06:00:00.000Z',
};

const region = testBranch();
async function show(page: React.ReactNode, reportDays: number | null = null) {
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions: ['reports.view', 'orders.view', 'payments.collect'],
    plan: reportDays === null ? undefined : { limits: { reportDays }, usage: {} },
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {page}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
  await act(async () => {});
}
const WEEK = { from: '2026-12-18', to: '2026-12-24' };
const button = (name: string | RegExp) => screen.getByRole('button', { name });

// The tab strip watches its size and scroll; jsdom does neither.
beforeAll(() => {
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T06:00:00Z'), toFake: ['Date'] });
  window.history.replaceState(null, '', '/admin/dashboard/');
  for (const mock of [replace, refetch, asked]) mock.mockReset();
  answer = {};
});

describe.each([
  ['Sales', <SalesReportPage key="s" />, '/admin/dashboard/sales'],
  ['the Kitchen report', <KitchenTimesPage key="k" />, '/admin/dashboard/kitchen-times'],
])('the days of %s', (_name, page, path) => {
  it('are the last week, and one tap away from the others', async () => {
    await show(page);
    expect(asked).toHaveBeenLastCalledWith(region.id, expect.objectContaining(WEEK));
    expect(button('Last 7 days')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByLabelText('From')).toBeNull();
    fireEvent.click(button('Yesterday'));
    const [href, options] = replace.mock.lastCall as [string, object];
    expect(href.replace('/?', '?')).toBe(`${path}?from=2026-12-23&to=2026-12-23`);
    expect(options).toEqual({ scroll: false });
  });

  it("open their own boxes, and always for days that aren't a quick span", async () => {
    await show(page);
    fireEvent.click(button('Pick dates'));
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(button('Last 7 days')).toHaveAttribute('aria-pressed', 'false');
    act(() => window.history.replaceState(null, '', '?from=2026-12-02&to=2026-12-05'));
    await waitFor(() =>
      expect(asked).toHaveBeenLastCalledWith(
        region.id,
        expect.objectContaining({ from: '2026-12-02', to: '2026-12-05' }),
      ),
    );
    fireEvent.click(button('Pick dates'));
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(button('Pick dates')).toHaveAttribute('aria-pressed', 'true');
  });

  it("offer only spans within the package's history", async () => {
    await show(page, 10);
    expect(button('Last 7 days')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Last 30 days' })).toBeNull();
  });

  it('say why there is no report: a failure to try again, or the package', async () => {
    answer = { isError: true, error: new Error('down') };
    await show(page);
    fireEvent.click(button(/try again/i));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it("say the package's history is shorter, with nothing to try again", async () => {
    answer = {
      isError: true,
      error: new ApiError(403, '/sales', { error: 'plan_limit', limit: 'reportDays', max: 30 }),
    };
    await show(page);
    expect(screen.queryByRole('button', { name: /try again/i })).toBeNull();
    expect(screen.getByText(/Your package shows the last 30 days/)).toBeInTheDocument();
  });
});

describe('Sales on paper', () => {
  it('prints a sheet with the days and what they are compared with, then takes it away', async () => {
    answer = { data: sales };
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    await show(<SalesReportPage />);
    expect(screen.getByText('Compared with').parentElement).toHaveTextContent(/11–17 Dec 2026/);
    expect(document.querySelector('[data-print-sheet]')).toBeNull();
    fireEvent.click(button('Print this report'));
    await waitFor(() => expect(print).toHaveBeenCalledOnce());
    const sheet = document.querySelector('[data-print-sheet]');
    expect(sheet).toHaveTextContent(region.name);
    expect(sheet).toHaveTextContent(/18–24 Dec 2026/);
    expect(document.documentElement).toHaveClass('printing-sales');
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(document.querySelector('[data-print-sheet]')).toBeNull();
    expect(document.documentElement).not.toHaveClass('printing-sales');
  });
});

describe.each([
  ['Orders', <OrderHistory key="o" />, '/admin/dashboard/orders/history'],
  ['Payments', <PaymentHistory key="p" />, '/admin/dashboard/payments/history'],
])('%s › History', (_name, page, path) => {
  it('opens on the last week, and goes to other days by a quick range', async () => {
    await show(page);
    expect(asked).toHaveBeenLastCalledWith(region.id, expect.objectContaining(WEEK));
    fireEvent.click(button(/30 days/));
    expect((replace.mock.lastCall as [string])[0].replace('/?', '?')).toBe(
      `${path}?from=2026-11-25&to=2026-12-24`,
    );
  });

  it('keeps the days in the address, and offers to try again when it cannot load', async () => {
    window.history.replaceState(null, '', '?from=2026-12-01&to=2026-12-03');
    answer = { isError: true };
    await show(page);
    expect(asked).toHaveBeenLastCalledWith(
      region.id,
      expect.objectContaining({ from: '2026-12-01', to: '2026-12-03' }),
    );
    fireEvent.click(button(/try again/i));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
