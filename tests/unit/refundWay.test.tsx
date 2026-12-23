import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { RefundDialog } from '@/components/admin/payments/RefundDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { refundWays } from '@/lib/adminPayments';
import type { AdminBranch } from '@/types/admin';
import type { Order, PaymentTransaction } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Audit M4 (ADR-106): staff choose how a refund goes back. It starts on the way the guest last
 * paid; only cash says it comes out of the drawer.
 */

const sent: { body: { method?: string; amount?: number } }[] = [];
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useRefundOrder: () => ({
    isPending: false,
    mutate: (variables: (typeof sent)[number]) => sent.push(variables),
  }),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));
// jsdom doesn't lay anything out: the dialog only watches its size for scroll hints.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

const paidWith = (...payments: Partial<PaymentTransaction>[]) =>
  ({
    id: 'A105',
    mode: 'dineIn',
    table: 4,
    customerName: 'Asha',
    placedAt: '2026-12-17T07:30:00Z',
    status: 'served',
    items: [],
    itemTotal: 500,
    total: 500,
    charges: [],
    timeline: [],
    payment: {
      status: 'paid',
      method: 'counter',
      paid: 500,
      transactions: payments.map((p, i) => ({
        id: `A105-T${i + 1}`,
        kind: 'payment',
        amount: 250,
        channel: 'inPerson',
        method: 'cash',
        at: '2026-12-17T08:00:00Z',
        ...p,
      })),
    },
  }) as unknown as Order;

describe('the ways a refund can go back', () => {
  const atTable = ['card', 'upi', 'cash'];

  it('lists cash first, then the branch’s other ways; online only after an online payment', () => {
    expect(refundWays(paidWith({ method: 'upi' }), atTable)).toEqual({
      ways: ['cash', 'card', 'upi'],
      start: 'upi',
    });
    expect(
      refundWays(paidWith({ channel: 'online', method: 'esewa' }, { method: 'card' }), atTable),
    ).toEqual({ ways: ['online', 'cash', 'card', 'upi'], start: 'card' });
    expect(refundWays(paidWith({ method: 'card' }, { channel: 'online' }), atTable).start).toBe(
      'online',
    );
  });

  it('starts on cash after a booking’s advance or a way no longer offered', () => {
    expect(refundWays(paidWith({ method: 'upi' }, { method: 'deposit' }), atTable).start).toBe(
      'upi',
    );
    expect(refundWays(paidWith({ method: 'fonepay' }), atTable).start).toBe('cash');
    // Cash is always there, even where the branch doesn't take it at the table.
    expect(refundWays(paidWith({ method: 'card' }), ['card']).ways).toEqual(['cash', 'card']);
  });
});

describe('the refund form', () => {
  const region = testBranch();
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions: ['refunds.give'],
  } as unknown as AdminBranch;
  const show = (order: Order) =>
    render(
      <ApiTestProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <RefundDialog order={order} onClose={() => undefined} />
        </AdminWorkspaceProvider>
      </ApiTestProvider>,
    );

  it('starts on the way the guest paid, and sends the way chosen', async () => {
    show(paidWith({ method: 'upi', amount: 500 }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Goodwill' }));
    const upi = screen.getByRole('radio', { name: /UPI/ });
    expect(upi).toBeChecked();
    expect(screen.getByRole('note')).toHaveTextContent('not the cash drawer');

    fireEvent.click(screen.getByRole('button', { name: /^Refund/ }));
    expect(sent.at(-1)?.body).toMatchObject({ method: 'upi', amount: 500 });

    fireEvent.click(screen.getByRole('radio', { name: /Cash/ }));
    expect(screen.getByRole('note')).toHaveTextContent('in cash now');
    fireEvent.click(screen.getByRole('button', { name: /^Refund/ }));
    expect(sent.at(-1)?.body).toMatchObject({ method: 'cash' });
  });
});
