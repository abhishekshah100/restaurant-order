import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ApiError } from '@/api/client';
import { OrderDetailDialog } from '@/components/admin/orders/OrderDetailDialog';
import { usePaymentText } from '@/components/admin/payments/usePaymentText';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Leaving part of the bill follows the person's limit (audit H5, API ADR-105). Anyone collecting
 * may leave off small change; beyond it, the server refuses (403 waive_limit, with their limit
 * and the small change) and nothing is taken. Staff are told what they may leave off and to ask
 * a manager.
 */

// The server refuses what's left off.
const refused = new ApiError(403, 'x', { error: 'waive_limit', limit: 0, allowance: 10 } as never);
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useCollectPayment: () => ({
    mutate: (_vars: unknown, options?: { onError?: (error: unknown) => void }) =>
      options?.onError?.(refused),
    isPending: false,
  }),
}));

// jsdom has no ResizeObserver (the dialog's scroll hints watch its size).
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.take', 'orders.view', 'payments.collect'],
} as unknown as AdminBranch;

const PLACED = new Date().toISOString();
const item = {
  dishSlug: 'dal-makhani',
  name: 'Dal Makhani',
  veg: true,
  quantity: 2,
  details: [],
  unitPrice: 299,
};
const order = {
  id: 'A107',
  branchId: region.id,
  mode: 'dineIn',
  table: 2,
  customerName: 'Asha',
  placedBy: 'other',
  placedAt: PLACED,
  status: 'served',
  items: [item],
  itemTotal: 598,
  total: 628,
  timeline: [{ status: 'served', time: '', at: PLACED }],
  rounds: [
    {
      number: 1,
      placedAt: PLACED,
      status: 'served',
      items: [item],
      timeline: [{ status: 'served', time: '', at: PLACED }],
      changeableUntil: PLACED,
    },
  ],
  payment: { status: 'unpaid', method: 'counter', transactions: [] },
} as unknown as Order;

const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiTestProvider>
    <ToastProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {children}
      </AdminWorkspaceProvider>
    </ToastProvider>
  </ApiTestProvider>
);

describe('leaving off more than the person may', () => {
  it('says to ask a manager, with what they may leave off', async () => {
    render(<OrderDetailDialog order={order} onClose={vi.fn()} initialView="collect" />, {
      wrapper,
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Collect/ }));
    expect(
      await screen.findByText(
        'You can leave off small change only, up to ₹10. Ask a manager to leave off more.',
      ),
    ).toBeTruthy();
  });

  it('names a role’s own limit when it has one', () => {
    const { result } = renderHook(() => usePaymentText(), { wrapper });
    expect(result.current.waiveLimit({ limit: 10, allowance: 10 })).toBe(
      "That's more than you can leave off: up to 10% of the bill with any discounts, or small change up to ₹10. Ask a manager to leave off more.",
    );
  });
});
