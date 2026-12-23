import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useCollectChoice } from '@/components/admin/payments/CollectFields';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Collect payment sends the amount it shows as due (audit M3, API ADR-103): the server takes
 * nothing if the bill changed while the form was open. It's what's due on the orders shown,
 * whatever part is left, however it's paid, to the currency's smallest unit.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['payments.collect'],
} as unknown as AdminBranch;

const order = (id: string, total: number, paid?: number) =>
  ({
    id,
    total,
    status: 'served',
    payment: { status: 'unpaid', ...(paid === undefined ? {} : { paid }) },
  }) as unknown as Order;

const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiTestProvider>
    <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
      {children}
    </AdminWorkspaceProvider>
  </ApiTestProvider>
);

describe('the amount Collect payment shows is sent with it', () => {
  it('sends what is still due on the bill shown', () => {
    const { result } = renderHook(() => useCollectChoice([order('o1', 628, 300)]), { wrapper });
    expect(result.current.body).toMatchObject({ method: 'cash', due: 328 });
  });

  it('adds up a table to the paisa, with no stray decimals', () => {
    const { result } = renderHook(
      () => useCollectChoice([order('o1', 0.1), order('o2', 0.2), order('o3', 100.35)]),
      { wrapper },
    );
    expect(result.current.body.due).toBe(100.65);
  });

  it('sends the whole amount due when part of it is left', () => {
    const { result } = renderHook(() => useCollectChoice([order('o1', 401)]), { wrapper });
    act(() => result.current.leaveOf(1, 'noChange'));
    expect(result.current.body).toMatchObject({
      due: 401,
      waive: { amount: 1, reason: 'noChange' },
    });
  });
});
