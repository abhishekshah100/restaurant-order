import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { DrawerExpenseOptions } from '@/api/contracts';
import { CashMoveDialog } from '@/components/admin/cash/CashMoveDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Cash taken out for something bought is an expense in one step (backend ADR-122); kitchen food
 * only where stock doesn't count it, and as before where there is no list of what it can be for.
 */

const spent = vi.fn();
const moved = vi.fn();
let options: DrawerExpenseOptions | undefined;
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useDrawerExpenseOptions: (_branch: string, enabled: boolean) => ({
    data: enabled ? options : undefined,
    isLoading: false,
  }),
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useAddDrawerExpense: () => ({ mutate: spent, isPending: false }),
  useMoveCash: () => ({ mutate: moved, isPending: false }),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));

// The dialog watches its size; the test page has none.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const show = (features: string[] = ['cashRegister', 'expenses'], kind: 'in' | 'out' = 'out') => {
  const region = testBranch();
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions: ['cash.manage'],
    features,
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <CashMoveDialog kind={kind} onClose={() => undefined} />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
  fireEvent.change(screen.getByLabelText('How much?'), { target: { value: '300' } });
};
const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const send = () => fireEvent.click(screen.getByRole('button', { name: /^Take out/ }));
const sent = (mutate: typeof spent) =>
  (mutate.mock.calls[0]?.[0] as { body: Record<string, unknown> } | undefined)?.body;

beforeEach(() => {
  spent.mockClear();
  moved.mockClear();
  options = { categories: [{ id: 'c-gas', name: 'Cooking gas' }], food: 'stock' };
});

describe('taking cash out for something bought', () => {
  it('asks what it was, and records the expense from the drawer', () => {
    show();
    pick('Bought something');
    send();
    expect(screen.getByRole('alert')).toHaveTextContent('Choose what it bought.');
    pick('Cooking gas');
    fireEvent.change(screen.getByLabelText(/Who was paid/), { target: { value: 'Gas depot' } });
    send();
    expect(sent(spent)).toMatchObject({ amount: 300, categoryId: 'c-gas', paidTo: 'Gas depot' });
    expect(moved).not.toHaveBeenCalled();
  });

  it('kitchen food stays cash taken out where stock counts it, and says where to add it', () => {
    show();
    pick('Bought something');
    pick('Food for the kitchen');
    expect(screen.getByText(/Add the food in Purchases too/)).toBeInTheDocument();
    send();
    expect(sent(moved)).toMatchObject({
      kind: 'out',
      reason: 'supplies',
      note: 'Food for the kitchen',
    });
    expect(spent).not.toHaveBeenCalled();
  });

  it('kitchen food is an expense without stock', () => {
    options = { categories: [], food: 'expense' };
    show();
    pick('Bought something');
    pick('Food for the kitchen');
    send();
    expect(sent(spent)).toMatchObject({ amount: 300, food: true });
  });

  it('other reasons are as before', () => {
    show();
    pick('Owner took cash');
    send();
    expect(sent(moved)).toMatchObject({ reason: 'withdrawal' });
  });

  it('without the list, it is recorded as cash taken out', () => {
    show(['cashRegister']);
    pick('Bought supplies');
    send();
    expect(sent(moved)).toMatchObject({ reason: 'supplies', amount: 300 });
  });

  it('cash put in has nothing bought', () => {
    show(undefined, 'in');
    expect(screen.queryByRole('radio', { name: 'Bought something' })).toBeNull();
  });
});
