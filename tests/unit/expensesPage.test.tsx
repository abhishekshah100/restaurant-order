import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { CashSession, Expense, ExpensesResponse } from '@/api/contracts';
import { MovementList } from '@/components/admin/cash/CashRegister';
import { Expenses } from '@/components/admin/expenses/Expenses';
import { ExpenseDetailsDialog } from '@/components/admin/expenses/ExpenseDetailsDialog';
import { ExpenseFormDialog } from '@/components/admin/expenses/ExpenseFormDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The Expenses page: the totals and the list (a cancelled one crossed out, still there), the form
 * (what's missing says so; the drawer's amount locked once it closed), cancelling with why, and
 * the cash register's entry for it, with no Edit or Reverse.
 */

const add = vi.fn();
const cancel = vi.fn();
const data: ExpensesResponse = {
  from: '2026-12-01',
  to: '2026-12-17',
  total: { count: 1, amount: 45000.5, tax: 0 },
  byCategory: [{ id: 'c1', name: 'Rent', count: 1, amount: 45000.5 }],
  byMethod: [{ method: 'bank', count: 1, amount: 45000.5 }],
  expenses: [
    {
      id: 'e1',
      day: '2026-12-02',
      category: { id: 'c1', name: 'Rent' },
      amount: 45000.5,
      method: 'bank',
      paidTo: 'Landlord',
      added: { at: '2026-12-02T05:00:00Z', by: 'Asha' },
    },
    {
      id: 'e2',
      day: '2026-12-02',
      category: { id: 'c2', name: 'Water' },
      amount: 900,
      method: 'cash',
      added: { at: '2026-12-02T04:00:00Z', by: 'Asha' },
      cancelled: { at: '2026-12-02T06:00:00Z', by: 'Asha', reason: 'Added twice' },
    },
  ],
};

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useExpenses: () => ({ data: { pages: [data] }, hasNextPage: false }),
  useExpenseCategories: () => ({
    data: {
      categories: [
        { id: 'c1', name: 'Rent', hidden: false },
        { id: 'c2', name: 'Water', hidden: true },
      ],
    },
  }),
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useAddExpense: () => ({ mutate: add, isPending: false }),
  useCancelExpense: () => ({ mutate: cancel, isPending: false }),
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
  permissions: ['cash.manage', 'cash.review', 'expenses.manage'],
} as unknown as AdminBranch;

const show = (children: React.ReactNode, at: AdminBranch = branch) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={at} region={region} canSwitch={false}>
          {children}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

beforeEach(() => {
  add.mockReset();
  cancel.mockReset();
});

describe('the Expenses page', () => {
  it('shows the total with its paisa, the shares, and a cancelled one still listed', async () => {
    show(<Expenses />);
    expect((await screen.findAllByText(/45,000\.50/)).length).toBeGreaterThan(2);
    const cancelled = screen.getByRole('button', { name: /for Water · Cancelled/ });
    expect(within(cancelled).getByText(/Added twice/)).toBeTruthy();
    // The day's total leaves it out.
    expect(screen.getByRole('heading', { level: 3 }).textContent).toMatch(/45,000\.50$/);
  });
});

describe('adding an expense', () => {
  it('says what is missing, then sends it once', async () => {
    show(<ExpenseFormDialog today="2026-12-17" onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(screen.getByText(/Type how much was paid/)).toBeTruthy();
    expect(screen.getByText('Choose what it was for.')).toBeTruthy();
    expect(screen.getByText('Choose how it was paid.')).toBeTruthy();
    expect(add).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/How much/), { target: { value: '1200' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Cash from the drawer' }));
    fireEvent.click(screen.getByLabelText(/What was it for/));
    // A hidden category isn't offered.
    expect(screen.queryByRole('option', { name: 'Water' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Rent' }));
    fireEvent.click(screen.getByRole('button', { name: /^Add .*1,200$/ }));
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0]?.[0]).toMatchObject({
      body: { amount: 1200, categoryId: 'c1', method: 'drawer', day: '2026-12-17' },
    });
  });

  it('keeps the amount and the way of one whose drawer closed', async () => {
    const closed: Expense = {
      ...(data.expenses[0] as Expense),
      amount: 300,
      method: 'drawer',
      drawerClosed: true,
    };
    show(<ExpenseFormDialog today="2026-12-17" editing={closed} onClose={vi.fn()} />);
    expect((await screen.findByLabelText(/How much/)).matches(':disabled')).toBe(true);
    for (const way of screen.getAllByRole('radio')) expect(way.matches(':disabled')).toBe(true);
  });
});

it('cancels only with a reason', async () => {
  show(
    <ExpenseDetailsDialog
      expense={data.expenses[0] as Expense}
      onEdit={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel expense' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel expense' }));
  expect(screen.getByText('Say why.')).toBeTruthy();
  expect(cancel).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Why?'), { target: { value: ' Added twice ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel expense' }));
  expect(cancel.mock.calls[0]?.[0]).toMatchObject({ id: 'e1', reason: 'Added twice' });
});

describe('an expense in the cash register', () => {
  const session: CashSession = {
    id: 's1',
    number: 1,
    openedAt: '2026-12-17T03:30:00Z',
    float: 1000,
    movements: [
      { id: 'm1', kind: 'out', amount: 300, reason: 'expense', at: '2026-12-17T05:00:00Z' },
    ],
  };
  const list = <MovementList session={session} onEdit={vi.fn()} onReverse={vi.fn()} />;

  it('links to Expenses, without Edit or Reverse', async () => {
    show(list);
    expect(
      (await screen.findByRole('link', { name: 'See expenses' })).getAttribute('href'),
    ).toMatch(/^\/admin\/dashboard\/expenses\/?$/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has no link for staff who cannot open Expenses', async () => {
    show(list, { ...branch, permissions: ['cash.manage'] } as AdminBranch);
    expect(await screen.findByText('Expense')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
