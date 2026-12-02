import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { CashSession } from '@/api/contracts';
import { MovementList } from '@/components/admin/cash/CashRegister';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A wrong cash in or out on the open drawer: Reverse on each entry that can be (not one already
 * reversed, not a booking's deposit); a reversed one stays, struck through, with who and why.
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
    { id: 'm1', kind: 'out', amount: 500, reason: 'supplies', at: '2026-12-02T05:00:00Z' },
    {
      id: 'm2',
      kind: 'in',
      amount: 200,
      reason: 'float',
      at: '2026-12-02T05:30:00Z',
      reversed: { at: '2026-12-02T05:40:00Z', by: 'Asha', note: 'Typed twice' },
    },
    { id: 'm3', kind: 'in', amount: 400, reason: 'deposit', at: '2026-12-02T06:00:00Z' },
  ],
};

const renderList = (onReverse?: (id: string) => void) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <MovementList session={session} onReverse={onReverse && ((m) => onReverse(m.id))} />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

describe('reversing cash added or taken out', () => {
  it('offers Reverse only on an entry that can be reversed', async () => {
    const onReverse = vi.fn();
    const { findAllByRole, getByText } = renderList(onReverse);
    const buttons = (await findAllByRole('button')).filter((b) => b.textContent === 'Reverse');
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0] as HTMLElement);
    expect(onReverse).toHaveBeenCalledWith('m1');
    expect(getByText(/Reversed by Asha · .* · Typed twice/)).toBeTruthy();
    expect(getByText('Booking deposit')).toBeTruthy();
  });

  it('shows no Reverse without the right to run the drawer (a closed one, or reading only)', async () => {
    const { findByText, queryByText } = renderList();
    await findByText(/Reversed by Asha/);
    expect(queryByText('Reverse')).toBeNull();
  });
});
