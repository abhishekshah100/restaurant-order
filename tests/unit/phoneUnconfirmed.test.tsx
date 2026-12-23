import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrderListItem } from '@/components/admin/orders/OrderListItem';
import { OrderSummary } from '@/components/admin/orders/OrderSummary';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { TicketCard } from '@/components/kitchen/board/TicketCard';
import { kitchenTickets } from '@/lib/kitchenBoard';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * "Number not confirmed" (API ADR-102): before texts start, no code proves a guest's number, so
 * staff see it on a guest's takeaway or delivery: the order list, the order itself and the
 * kitchen's ticket. Nothing is said on other orders.
 */

vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.take', 'orders.view'],
} as unknown as AdminBranch;

const PLACED = '2026-12-23T13:30:00Z';

const takeaway = (unconfirmed: boolean) =>
  ({
    id: 'A107',
    branchId: region.id,
    mode: 'takeaway',
    customerName: 'Sita',
    customerPhone: '9811122233',
    ...(unconfirmed ? { phoneUnconfirmed: true } : {}),
    pickup: { at: '2026-12-23T14:00:00Z', asap: true },
    placedBy: 'other',
    placedAt: PLACED,
    status: 'received',
    items: [
      {
        dishSlug: 'dal-makhani',
        name: 'Dal Makhani',
        veg: true,
        quantity: 1,
        details: [],
        unitPrice: 299,
      },
    ],
    itemTotal: 299,
    total: 314,
    timeline: [{ status: 'received', time: '', at: PLACED }],
    rounds: [
      {
        number: 1,
        placedAt: PLACED,
        status: 'received',
        items: [
          {
            dishSlug: 'dal-makhani',
            name: 'Dal Makhani',
            veg: true,
            quantity: 1,
            details: [],
            unitPrice: 299,
          },
        ],
        timeline: [{ status: 'received', time: '', at: PLACED }],
        changeableUntil: PLACED,
      },
    ],
    payment: { status: 'unpaid', method: 'pickup', paid: 0, transactions: [] },
  }) as unknown as Order;

const inWorkspace = (children: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {children}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

const MARK = 'Number not confirmed';
const HINT = /Number not confirmed: no code was checked/;

describe('Number not confirmed', () => {
  it('shows on the order list and in the order when no code confirmed the number', async () => {
    inWorkspace(
      <>
        <OrderListItem
          order={takeaway(true)}
          now={null}
          onOpen={() => undefined}
          onAction={() => undefined}
        />
        <OrderSummary order={takeaway(true)} />
      </>,
    );
    expect(await screen.findByText(MARK)).toBeTruthy();
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('says nothing when the number was confirmed', async () => {
    inWorkspace(
      <>
        <OrderListItem
          order={takeaway(false)}
          now={null}
          onOpen={() => undefined}
          onAction={() => undefined}
        />
        <OrderSummary order={takeaway(false)} />
      </>,
    );
    await screen.findByText(/Call guest/);
    expect(screen.queryByText(MARK)).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it('shows on the kitchen’s ticket', async () => {
    const card = (unconfirmed: boolean) => {
      const [ticket] = kitchenTickets([takeaway(unconfirmed)], region);
      return (
        <TicketCard
          ticket={ticket!}
          now={null}
          station="all"
          categoryOf={() => undefined}
          dishOf={() => undefined}
          onTogglePlated={() => undefined}
          onStep={() => undefined}
          onCantMake={() => undefined}
          waiting={false}
        />
      );
    };
    const { unmount } = inWorkspace(card(true));
    expect(await screen.findByText(MARK)).toBeTruthy();
    unmount();
    inWorkspace(card(false));
    await screen.findByText(/A107/);
    expect(screen.queryByText(MARK)).toBeNull();
  });
});
