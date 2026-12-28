import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TakenToday } from '@/components/admin/home/TakenToday';
import { MethodBreakdown } from '@/components/admin/payments/MethodBreakdown';
import { PaymentHistory } from '@/components/admin/payments/PaymentHistory';
import { TodayStrip } from '@/components/admin/payments/TodayStrip';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Someone counting the open drawer blind isn't told the day's cash (backend ADR-121): the money
 * says it leaves cash out, and the day report, Excel and day totals wait for the count.
 */

const summary = (cashHidden: boolean) => ({
  collected: 700,
  refunds: 0,
  refundsPending: 0,
  net: 700,
  tips: 0,
  waived: 0,
  payments: 2,
  refundCount: 0,
  online: 0,
  inPerson: 700,
  cashTaken: cashHidden ? 0 : 300,
  byMethod: [],
  ...(cashHidden ? { cashHidden: true as const } : {}),
});
const cashPayment = {
  id: 'KTM-001-T1',
  orderId: 'KTM-001',
  mode: 'takeaway',
  customerName: 'Asha',
  kind: 'payment',
  method: 'cash',
  channel: 'inPerson',
  amount: 300,
  at: new Date().toISOString(),
};

let hidden = true;
const read = () => ({
  data: { pages: [{ summary: summary(hidden), transactions: [cashPayment], matching: 1 }] },
});
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useTodayPayments: () => read(),
  usePaymentHistory: () => read(),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: () => undefined }),
}));

const show = (page: React.ReactNode) => {
  const region = testBranch();
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions: ['payments.collect', 'cash.manage'],
    features: ['cashRegister'],
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {page}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
};
const strip = (cashHidden: boolean) => (
  <TodayStrip
    day={summary(cashHidden)}
    due={{ total: 0, earlierTotal: 0 }}
    bills={0}
    period="Today"
    onCollect={() => undefined}
    onReport={() => undefined}
    onExport={() => undefined}
  />
);
const HINT = 'Cash shows after the drawer is counted and closed.';

describe('counting the open drawer blind', () => {
  it('today: the money says it leaves cash out, with no day report or Excel', () => {
    show(strip(true));
    expect(screen.getByText('Taken today, without cash')).toBeInTheDocument();
    expect(screen.getByText('In person, without cash')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Day report' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Export to Excel' })).toBeNull();
  });

  it('today: whoever may see the cash has it all', () => {
    show(strip(false));
    expect(screen.getByText('Taken today')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Day report' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export to Excel' })).toBeInTheDocument();
  });

  it('by method: says when the cash shows, not an amount of 0', () => {
    show(<MethodBreakdown day={{ byMethod: [], cashInDrawer: 0, cashHidden: true }} />);
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.queryByText(/\b0\b/)).toBeNull();
  });

  it('Home says so too', () => {
    hidden = true;
    show(<TakenToday now={new Date()} />);
    expect(screen.getByRole('region', { name: 'Taken today, without cash' })).toBeInTheDocument();
  });

  it('history: no cash tile, day total or Excel; each payment stays', () => {
    hidden = true;
    show(<PaymentHistory />);
    expect(screen.getByRole('heading', { name: 'Net taken, without cash' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Excel file/ })).toBeNull();
    expect(screen.getAllByText('1 payment').length).toBeGreaterThan(0);
    expect(screen.queryByText(/1 payment · /)).toBeNull();
    expect(screen.getByText(/KTM-001/)).toBeInTheDocument();
  });

  it('history: as before for whoever may see the cash', () => {
    hidden = false;
    show(<PaymentHistory />);
    expect(screen.getByRole('heading', { name: 'Net taken' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Excel file/ })).toBeInTheDocument();
    expect(screen.getByText(/1 payment · /)).toBeInTheDocument();
  });
});
