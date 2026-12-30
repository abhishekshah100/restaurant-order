import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CollectFields, useCollectChoice } from '@/components/admin/payments/CollectFields';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Cash while the cash register is closed: why Collect waits is said right under the amount, above
 * the ways to pay, so it's seen on a phone without scrolling.
 */

vi.mock('@/api/backend', async (original) => ({
  ...(await original<typeof import('@/api/backend')>()),
  isBackendEnabled: () => true,
}));
let current: object | null = null;
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<typeof import('@/api/hooks')>()),
  useCashRegister: () => ({ data: { current } }),
  useReservations: () => ({ data: undefined }),
}));

const region = testBranch();
const branch = (permissions: string[]) =>
  ({
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions,
  }) as unknown as AdminBranch;
const orders = [
  { id: 'o1', total: 572, status: 'served', items: [], payment: { status: 'unpaid' } },
] as unknown as Order[];

function Form() {
  return <CollectFields orders={orders} choice={useCollectChoice(orders)} onCollect={() => {}} />;
}
const show = (permissions = ['payments.collect', 'cash.manage']) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch(permissions)} region={region} canSwitch={false}>
        <Form />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

const CLOSED = 'The cash register is closed';
const isBefore = (a: Element, b: Element) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

afterEach(() => {
  cleanup();
  current = null;
});

describe('cash while the cash register is closed', () => {
  it('says why between the amount and the ways to pay, once', () => {
    show();
    const why = screen.getByText(CLOSED);
    expect(isBefore(screen.getByText('To collect'), why)).toBe(true);
    expect(isBefore(why, screen.getByRole('radio', { name: 'Cash' }))).toBe(true);
    expect(screen.getByRole('button', { name: 'Open register' })).toBeTruthy();
  });

  it('goes for another way to pay, and with the register open', () => {
    show();
    const other = screen
      .getAllByRole('radio')
      .find((r) => (r as HTMLInputElement).value !== 'cash');
    fireEvent.click(other!);
    expect(screen.queryByText(CLOSED)).toBeNull();
    cleanup();
    current = { id: 's1' };
    show();
    expect(screen.queryByText(CLOSED)).toBeNull();
  });

  it('offers to open it only to staff who can', () => {
    show(['payments.collect']);
    expect(screen.getByText(CLOSED)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open register' })).toBeNull();
  });

  it('comes after a split payment’s ways, once', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Split payment/ }));
    const ways = screen.getAllByRole('radio');
    expect(isBefore(ways[ways.length - 1]!, screen.getByText(CLOSED))).toBe(true);
  });
});
