import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RefundsPage } from '@/components/admin/refunds/RefundsPage';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { PaymentHistoryQuery, PaymentHistoryResponse } from '@/api/contracts';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Refunds & cancellations: money given back is compared with the days before up to the same time
 * while today is among the days shown (ADR-117), and not past the package's History days.
 */

const asked: Omit<PaymentHistoryQuery, 'cursor'>[] = [];
let previous: PaymentHistoryResponse['previous'];
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  usePaymentHistory: (_branch: string, query: (typeof asked)[number]) => {
    asked.push(query);
    return {
      data: { pages: [{ transactions: [], ...(query.compare ? { previous } : {}) }] },
      refetch: () => undefined,
    };
  },
  useBranchOrders: () => ({ data: { orders: [] }, refetch: () => undefined }),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));

const show = (reportDays: number | null = null) => {
  asked.length = 0;
  const region = testBranch();
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions: ['reports.view'],
    plan: { limits: { reportDays } },
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <RefundsPage />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
};

describe('refunds compared with the days before', () => {
  it('says up to when while today still runs', () => {
    previous = { from: '2026-12-15', to: '2026-12-21', upTo: '14:00', refunds: 40 };
    show();
    expect(screen.getByText(/40.* in the previous 7 days, up to 2:00 PM/)).toBeInTheDocument();
  });

  it('says no time for finished days', () => {
    previous = { from: '2026-12-26', to: '2026-12-26', refunds: 25 };
    show();
    expect(screen.getByText(/25.* in the previous day$/)).toBeInTheDocument();
  });

  it('shows nothing when the server sends no comparison', () => {
    previous = undefined;
    show();
    expect(screen.queryByText(/in the previous/)).toBeNull();
  });

  it('asks for no comparison past the History days', () => {
    show(7);
    expect(asked.some((q) => q.compare)).toBe(false);
    show(30);
    expect(asked.some((q) => q.compare)).toBe(true);
  });
});
