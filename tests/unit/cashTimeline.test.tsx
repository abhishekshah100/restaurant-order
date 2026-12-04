import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, within } from '@testing-library/react';
import type { CashSession } from '@/api/contracts';
import { MovementList } from '@/components/admin/cash/CashRegister';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The drawer's cash in and out, in one list, newest first: orders paid in cash (or refunded) with
 * their order, and the cash added or taken out by hand, which can be edited (showing what it was
 * first) and reversed. A cashier counting blind sees how many orders, not their amounts.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['cash.manage'],
} as unknown as AdminBranch;

const session: CashSession = {
  id: 's1',
  number: 3,
  openedAt: '2026-12-02T03:30:00Z',
  float: 1000,
  movements: [
    {
      id: 'm1',
      kind: 'out',
      amount: 50,
      reason: 'supplies',
      at: '2026-12-02T05:00:00Z',
      by: 'Ravi',
      edited: { at: '2026-12-02T05:10:00Z', by: 'Asha', was: 500 },
    },
    { id: 'm2', kind: 'in', amount: 400, reason: 'deposit', at: '2026-12-02T06:00:00Z' },
  ],
  orderCash: [
    {
      id: 'A105-T1',
      order: 'A105',
      mode: 'dineIn',
      table: 5,
      kind: 'payment',
      amount: 1240,
      tip: 20,
      at: '2026-12-02T04:00:00Z',
    },
    {
      id: 'A107-T2',
      order: 'A107',
      mode: 'takeaway',
      kind: 'refund',
      amount: 120,
      at: '2026-12-02T05:30:00Z',
    },
  ],
  orderCashCount: 2,
};

const renderList = (s: CashSession, onEdit?: (id: string) => void) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <MovementList
          session={s}
          onEdit={onEdit && ((m) => onEdit(m.id))}
          onReverse={onEdit && (() => {})}
        />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

describe('the drawer’s cash in and out', () => {
  it('lists orders’ cash and cash by hand by time; Edit only on what was added by hand', async () => {
    const onEdit = vi.fn();
    const { findByRole, getByText, getAllByRole } = renderList(session, onEdit);
    expect((await findByRole('heading')).textContent).toBe('Cash in and out (4)');
    const rows = getAllByRole('listitem').map((li) => li.textContent ?? '');
    // Newest first.
    expect(rows[0]).toMatch(/^Booking deposit/);
    expect(rows[1]).toMatch(/^Order #A107 · Takeaway.*Cash given back/);
    expect(rows[2]).toMatch(/^Bought supplies/);
    expect(rows[3]).toMatch(/^Order #A105 · Table 5Paid in cash/);
    // A correction shows what it was first.
    expect(getByText(/Edited by Asha · .* · was ₹500/)).toBeTruthy();
    // Edit: the hand entry only (not orders, not a booking's deposit).
    const edits = getAllByRole('button').filter((b) => b.textContent === 'Edit');
    expect(edits).toHaveLength(1);
    fireEvent.click(edits[0] as HTMLElement);
    expect(onEdit).toHaveBeenCalledWith('m1');
    expect(within(getAllByRole('listitem')[3] as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('counting blind: how many orders paid in cash, not their amounts', async () => {
    const blind = { ...session, orderCash: undefined, orderCashCount: 2 };
    const { findByText, queryByText } = renderList(blind);
    await findByText(/2 orders paid or refunded in cash/);
    expect(queryByText(/Order #A105/)).toBeNull();
    expect(queryByText('Edit')).toBeNull();
  });
});
