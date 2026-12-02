import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { QueueItemRow } from '@/components/admin/home/QueueItemRow';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { QueueItem } from '@/lib/adminService';
import type { AdminBranch, AdminOrderSummary } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A round ready on the dashboard: on an order of several rounds, which round of how many, what to
 * carry, which rounds are still cooking, and Serve round N; an order of one round as before.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['service.respond'],
} as unknown as AdminBranch;

const summary = (rounds: AdminOrderSummary['rounds']): AdminOrderSummary => ({
  id: 'KAT-005',
  token: 5,
  mode: 'dineIn',
  table: 5,
  customerName: 'Guest',
  placedAt: '2026-12-02T13:00:00Z',
  status: 'preparing',
  itemCount: 3,
  total: 600,
  due: 600,
  paymentStatus: 'unpaid',
  readyRounds: [
    {
      round: 1,
      itemCount: 2,
      readyAt: '2026-12-02T13:20:00Z',
      items: [
        { name: 'Chicken Momo', quantity: 1 },
        { name: 'Veg Momo', quantity: 1 },
      ],
    },
  ],
  rounds,
});

const renderRow = (order: AdminOrderSummary) => {
  const item: QueueItem = {
    key: 'ready:KAT-005:1',
    kind: 'ready',
    since: '2026-12-02T13:20:00Z',
    order,
    ready: order.readyRounds[0] as AdminOrderSummary['readyRounds'][number],
  } as QueueItem;
  return render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <ul>
          <QueueItemRow item={item} now={null} onAct={() => {}} />
        </ul>
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
};

describe('a ready round on the dashboard', () => {
  it('says which round of how many, what to carry, what is still cooking, and serves that round', () => {
    const { getByText, getByRole } = renderRow(
      summary([
        { number: 1, status: 'ready' },
        { number: 2, status: 'preparing' },
      ]),
    );
    expect(getByText('Round 1 of 2 ready · Order KAT-005')).toBeTruthy();
    expect(getByText('Token 5')).toBeTruthy();
    expect(getByText(/1 × Chicken Momo, 1 × Veg Momo/)).toBeTruthy();
    expect(getByText('Round 2 still cooking')).toBeTruthy();
    expect(getByRole('button', { name: /Serve round 1/ })).toBeTruthy();
  });

  it('works with a server older than the round details (no rounds, no dishes)', () => {
    const older = summary(undefined);
    const ready = { round: 1, itemCount: 2, readyAt: '2026-12-02T13:20:00Z' };
    const { getByText, getByRole } = renderRow({ ...older, readyRounds: [ready] });
    expect(getByText('Order KAT-005 is ready')).toBeTruthy();
    expect(getByText(/2 items/)).toBeTruthy();
    expect(getByRole('button', { name: /Mark served/ })).toBeTruthy();
  });

  it('reads as before for an order of one round', () => {
    const { getByText, getByRole, queryByText } = renderRow(
      summary([{ number: 1, status: 'ready' }]),
    );
    expect(getByText('Order KAT-005 is ready')).toBeTruthy();
    expect(queryByText(/still cooking/)).toBeNull();
    expect(getByRole('button', { name: /Mark served/ })).toBeTruthy();
  });
});
