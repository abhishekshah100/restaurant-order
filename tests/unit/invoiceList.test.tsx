import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { InvoiceRow, InvoicesResponse } from '@/api/contracts';
import { InvoiceList } from '@/components/admin/payments/InvoiceList';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Payments › Invoices, 50 at a time (API ADR-137): a list that fits one page shows as it is; a
 * longer one says how many are shown and gets the next ones on a tap, until all are shown. (The
 * server decides how long a page is: 3 here.)
 */

const apiGet = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
vi.mock('@/api/client', async (original) => ({ ...(await original<object>()), apiGet }));

beforeAll(() => {
  // jsdom has no ResizeObserver (the page's day picker watches its size).
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const DAYS = '?from=2026-12-01&to=2026-12-30';
const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['payments.collect'],
} as unknown as AdminBranch;

const row = (n: number): InvoiceRow => ({
  id: `id-${n}`,
  kind: 'invoice',
  number: `BLR/26-27/${String(n).padStart(6, '0')}`,
  fiscalYear: '26-27',
  issuedAt: '2026-12-12T08:00:00.000Z',
  date: { ad: '2026-12-12' },
  order: `BLR-${n}`,
  buyer: { name: 'Asha' },
  taxable: 500,
  tax: 25,
  total: 525,
  active: true,
  prints: 0,
  synced: false,
});
/** Invoices `newest` down to `oldest`, of `matching` in all. */
const page = (newest: number, oldest: number, matching: number, next?: string) =>
  ({
    from: '2026-12-01',
    to: '2026-12-30',
    invoices: Array.from({ length: newest - oldest + 1 }, (_, i) => row(newest - i)),
    matching,
    ...(next ? { next } : {}),
  }) satisfies InvoicesResponse;

const show = (search = DAYS) => {
  window.history.replaceState(null, '', `/admin/dashboard/payments/invoices/${search}`);
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <InvoiceList />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
};
const asked = () =>
  apiGet.mock.calls
    .map(([path]) => String(path))
    .filter((path) => path.includes('/invoices'))
    .map((path) => new URLSearchParams(path.split('?')[1]));
const more = () => screen.queryByRole('button', { name: 'Show more' });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-31T06:00:00Z'), toFake: ['Date'] });
  apiGet.mockReset();
});

describe('the invoice list', () => {
  it('shows a list that fits one page as it is', async () => {
    apiGet.mockResolvedValue(page(2, 1, 2));
    show();
    expect(await screen.findByText('BLR/26-27/000002')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'View' })).toHaveLength(2);
    expect(more()).toBeNull();
    expect(screen.queryByText(/^Showing/)).toBeNull();
    expect(asked().map(String)).toEqual(['from=2026-12-01&to=2026-12-30&limit=50']);
  });

  it('says how many are shown of a longer one, and gets the next ones on a tap', async () => {
    apiGet
      .mockResolvedValueOnce(page(8, 6, 8, 'c1'))
      .mockResolvedValueOnce(page(5, 3, 8, 'c2'))
      .mockResolvedValueOnce(page(2, 1, 8));
    show();
    expect(await screen.findByText('Showing 3 of 8')).toBeTruthy();
    fireEvent.click(more()!);
    expect(await screen.findByText('Showing 6 of 8')).toBeTruthy();
    fireEvent.click(more()!);
    expect(await screen.findByText('Showing 8 of 8')).toBeTruthy();
    // All of them, once each, in their order; nothing more to get.
    expect(screen.getAllByText(/^BLR\/26-27\//).map((el) => el.textContent)).toEqual(
      Array.from({ length: 8 }, (_, i) => row(8 - i).number),
    );
    expect(more()).toBeNull();
    expect(asked().map((q) => q.get('cursor'))).toEqual([null, 'c1', 'c2']);
    expect(asked().every((q) => q.get('limit') === '50')).toBe(true);
  });

  it('asks for one kind when it is picked, and says so when there are none', async () => {
    apiGet.mockResolvedValue({ from: '2026-12-01', to: '2026-12-30', invoices: [], matching: 0 });
    show(`${DAYS}&kind=creditNote`);
    expect(await screen.findByText('No invoices on these days.')).toBeTruthy();
    expect(asked().map((q) => q.get('kind'))).toEqual(['creditNote']);
    expect(more()).toBeNull();
  });
});
