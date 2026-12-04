import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useCollectChoice } from '@/components/admin/payments/CollectFields';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Collect payment: the Cash received box starts at the exact amount (what the Exact tap puts
 * in), so a guest paying exactly is one tap on Collect; what staff type replaces it and stays.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['payments.collect'],
} as unknown as AdminBranch;

const order = {
  id: 'o1',
  total: 1240,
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

describe('Collect payment cash received', () => {
  it('starts at the exact amount, ready to collect', () => {
    const { result } = renderHook(() => useCollectChoice([order]), { wrapper });
    expect(result.current.method).toBe('cash');
    expect(result.current.received).toBe('1240');
    expect(result.current.change).toBe(0);
  });

  it('keeps what staff type, even an empty box', () => {
    const { result } = renderHook(() => useCollectChoice([order]), { wrapper });
    act(() => result.current.setReceived('2000'));
    expect(result.current.received).toBe('2000');
    expect(result.current.change).toBe(760);
    act(() => result.current.setReceived(''));
    expect(result.current.received).toBe('');
  });
});
