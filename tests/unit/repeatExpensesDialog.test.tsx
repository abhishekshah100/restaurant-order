import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { AddExpenseRequest, Expense, ExpensesResponse } from '@/api/contracts';
import type { SentExpense } from '@/api/mutations/expenses';
import { RepeatCard } from '@/components/admin/expenses/RepeatCard';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Last month's costs again (Expenses): the card names what this month lacks; its dialog adds what
 * is ticked, one refused stays with why, and saving again sends only that one, as the same entry.
 */

type Answer = { onSuccess: (sent: SentExpense[]) => void };
const send = vi.fn<(vars: { bodies: AddExpenseRequest[] }, answer: Answer) => void>();
const read = vi.fn();
let list: Expense[] = [];
let more: Partial<ExpensesResponse> = {};

const expense = (
  id: string,
  name: string,
  day: string,
  amount: number,
  rest: Partial<Expense> = {},
): Expense => ({
  id,
  day,
  category: { id: name, name },
  amount,
  method: 'bank',
  added: { at: `${day}T05:00:00Z` },
  ...rest,
});

vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useExpenses: (branchId: string, filter: object, enabled: boolean) => {
    read(branchId, filter, enabled);
    return { data: enabled ? { pages: [{ expenses: list, ...more }] } : undefined };
  },
  useExpenseCategories: () => ({
    data: { categories: [{ id: 'Old', name: 'Old', hidden: true }] },
  }),
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useAddExpenses: () => ({ mutate: send, isPending: false }),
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

// jsdom doesn't lay pages out, so it has nothing to scroll.
Element.prototype.scrollIntoView = vi.fn();

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['expenses.manage'],
} as unknown as AdminBranch;

const show = () =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <RepeatCard
            days={{ from: '2026-12-01', to: '2026-12-17' }}
            before={{ from: '2026-11-01', to: '2026-11-30' }}
            today="2026-12-17"
          />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
const card = () => screen.findByRole('region', { name: 'Paid in November, not yet in December' });
const open = async () => {
  fireEvent.click(within(await card()).getByRole('button', { name: 'Add them' }));
  return screen.findByRole('dialog', { name: 'Paid again in December?' });
};
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

beforeEach(() => {
  send.mockReset();
  read.mockReset();
  more = {};
  list = [
    expense('rent', 'Rent', '2026-11-02', 45000, { paidTo: 'Landlord', note: 'November rent' }),
    expense('net', 'Internet', '2026-11-08', 1130, { tax: 130, method: 'wallet' }),
    expense('water', 'Water', '2026-11-20', 900, { method: 'drawer' }),
    expense('power', 'Electricity', '2026-11-12', 8200),
    expense('power-now', 'Electricity', '2026-12-11', 9100),
    expense('old', 'Old', '2026-11-12', 500),
    ...['03', '11', '24'].map((d) => expense(`gas${d}`, 'Gas', `2026-11-${d}`, 1900)),
  ];
});

describe('the card', () => {
  it('names what this month lacks, from one read of both months', async () => {
    show();
    expect(within(await card()).getByText(/^Rent, Internet and Water: .*47,030$/)).toBeTruthy();
    expect(read).toHaveBeenLastCalledWith(
      branch.id,
      { from: '2026-11-01', to: '2026-12-17', limit: 2000 },
      true,
    );
  });

  it('is not there for what is bought often, nor when only part of the list was read', async () => {
    const all = list;
    list = all.filter((e) => e.category.id === 'Gas');
    const { unmount } = show();
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(screen.queryByRole('region')).toBeNull();
    unmount();
    list = all;
    more = { next: 'e9' };
    show();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('is hidden for the month on this device, and Undo brings it back', async () => {
    const { unmount } = show();
    fireEvent.click(within(await card()).getByRole('button', { name: 'Hide this for December' }));
    expect(screen.queryByRole('region', { name: /^Paid in/ })).toBeNull();
    expect(read.mock.lastCall?.[2]).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    fireEvent.click(within(await card()).getByRole('button', { name: 'Hide this for December' }));
    unmount();
    show();
    await waitFor(() => expect(read.mock.lastCall?.[2]).toBe(false));
    expect(screen.queryByRole('region', { name: /^Paid in/ })).toBeNull();
  });
});

describe('its dialog', () => {
  it('adds only what is ticked, with last month’s details on the same day', async () => {
    show();
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add expenses' }));
    expect(within(dialog).getByRole('alert').textContent).toMatch('Tick what was paid first.');
    expect(send).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Rent/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Internet/ }));
    // The tax keeps its share of a changed amount.
    type(within(dialog).getByLabelText('Amount for Internet'), '2260');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add 2 expenses.*47,260$/ }));
    const { bodies } = send.mock.calls[0]![0];
    expect(bodies).toMatchObject([
      { day: '2026-12-02', amount: 45000, paidTo: 'Landlord' },
      { day: '2026-12-08', amount: 2260, tax: 260, method: 'wallet' },
    ]);
    // Last month's note named last month: never copied by itself.
    expect(bodies[0]).not.toHaveProperty('note');
    expect(new Set(bodies.map((b) => b.entryId)).size).toBe(2);
  });

  it('takes last month’s note with one tap, to put right', async () => {
    show();
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Rent/ }));
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Use the note again: November rent' }),
    );
    expect(within(dialog).getByLabelText(/^Note/)).toHaveValue('November rent');
    type(within(dialog).getByLabelText(/^Note/), 'December rent');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add 1 expense/ }));
    expect(send.mock.calls[0]![0].bodies).toMatchObject([{ note: 'December rent' }]);
  });

  it('keeps a refused one with why, and sends only that one again, as the same entry', async () => {
    show();
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tick all' }));
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add 3 expenses/ }));
    const [{ bodies }, answer] = send.mock.calls[0]!;
    const refusal = new ApiError(409, 'expenses', {
      success: false,
      error: 'register_closed',
    } as never);
    answer.onSuccess(
      bodies.map((b, i) => ({ entryId: b.entryId, ...(i === 2 ? { error: refusal } : {}) })),
    );
    expect(await screen.findByText(/^2 added\. 1 still to add/)).toBeTruthy();
    const left = within(dialog).getAllByRole('listitem');
    expect(left).toHaveLength(1);
    expect(within(left[0]!).getByRole('alert').textContent).toMatch(/cash drawer is closed/);
    // Opened, for another way to pay it.
    expect(within(left[0]!).getByLabelText(/How was it paid/)).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: /^Add 1 expense/ }));
    const [again, done] = send.mock.calls[1]!;
    expect(again.bodies.map((b) => b.entryId)).toEqual([bodies[2]!.entryId]);
    done.onSuccess(again.bodies.map((b) => ({ entryId: b.entryId })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText(/^1 expense added: .*900$/)).toBeTruthy();
  });

  it('says what is wrong on the row, opening the boxes it is in', async () => {
    show();
    const dialog = await open();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Internet/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /how Internet was paid/ }));
    type(within(dialog).getByLabelText(/On which day/), '2026-11-30');
    fireEvent.click(within(dialog).getByRole('button', { name: /how Internet was paid/ }));
    expect(within(dialog).queryByLabelText(/On which day/)).toBeNull();
    type(within(dialog).getByLabelText('Amount for Internet'), '');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Add 1 expense/ }));
    expect(send).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/Type how much was paid/)).toBeTruthy();
    expect(within(dialog).getByText(/^Choose a day from 1 Dec 2026 to 17 Dec 2026/)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialog).getByLabelText('Amount for Internet')),
    );
  });

  it('keeps what was bought often behind a button', async () => {
    show();
    const dialog = await open();
    expect(within(dialog).queryByRole('checkbox', { name: /Gas/ })).toBeNull();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Show 3 more, bought often in November' }),
    );
    expect(within(dialog).getAllByRole('checkbox', { name: /Gas/ })).toHaveLength(3);
  });
});
