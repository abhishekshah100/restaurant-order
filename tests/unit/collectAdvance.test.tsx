import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useCollectChoice } from '@/components/admin/payments/CollectFields';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch, Reservation } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A booking's advance is offered only on its own party's bills (API ADR-127): not to the next
 * guests at a table the party has left.
 */

let booking: Partial<Reservation>;
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useCashRegister: () => ({ data: undefined }),
  useReservations: () => ({ data: { reservations: [booking] } }),
}));

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['payments.collect'],
} as unknown as AdminBranch;
const order = {
  id: 'o1',
  table: 1,
  total: 314,
  status: 'served',
  payment: { status: 'unpaid' },
} as unknown as Order;
const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiTestProvider>
    <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
      {children}
    </AdminWorkspaceProvider>
  </ApiTestProvider>
);
const offered = (where: Partial<Reservation>) => {
  booking = {
    id: 'R1001',
    status: 'seated',
    deposit: { amount: 200, method: 'card', at: '', status: 'held' },
    ...where,
  };
  return renderHook(() => useCollectChoice([order]), { wrapper }).result.current;
};

describe("a booking's advance on Collect", () => {
  it('pays its part where its party sits', () => {
    const choice = offered({ table: 1, tables: [1], here: [1] });
    expect(choice.deposit).toMatchObject({ id: 'R1001', used: 200 });
    expect(choice.body).toMatchObject({ deposit: 'R1001', due: 314 });
  });

  it("isn't offered to the next guests once its party has left", () => {
    const choice = offered({ table: 1, tables: [1], here: [] });
    expect(choice.deposit).toBeFalsy();
    expect(choice.body).not.toHaveProperty('deposit');
  });

  it('is found by its tables with a server that does not say who is still there', () => {
    expect(offered({ table: 1 }).deposit).toMatchObject({ id: 'R1001' });
  });
});
