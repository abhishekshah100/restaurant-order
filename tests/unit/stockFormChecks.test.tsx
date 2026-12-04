import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { LevelsStep } from '@/components/admin/inventory/setup/LevelsStep';
import { BookingRulesDialog } from '@/components/admin/reservations/BookingRulesDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch, ReservationRules } from '@/types/admin';
import type { StockItem } from '@/types/inventory';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Stock and booking forms: Save stays tappable while something typed is wrong, and tapping it
 * says what under the box (or in the step's footer), saving nothing.
 */

const region = testBranch('ktm-thamel');
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['inventory.manage', 'reservation.manage'],
} as unknown as AdminBranch;

// Dialogs watch their size; jsdom has no ResizeObserver.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const wrap = (ui: ReactNode) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {ui}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

describe('booking rules', () => {
  it('names the range of a rule typed too high, and keeps the dialog open', async () => {
    const rules: ReservationRules = {
      noShowAfterMinutes: 15,
      depositPartySize: 0,
      depositPerPerson: 0,
      depositCancelHours: 24,
      depositAfterNoShows: 0,
    };
    const onClose = vi.fn();
    const { findByLabelText, getByRole, findByText } = wrap(
      <BookingRulesDialog rules={rules} onClose={onClose} />,
    );
    fireEvent.change(await findByLabelText(/Mark a no-show after/), { target: { value: '300' } });
    const save = getByRole('button', { name: /Save rules/ });
    expect(save).not.toHaveProperty('disabled', true);
    fireEvent.click(save);
    expect(await findByText('Enter a whole number from 0 to 240.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('inventory setup › when should we warn you?', () => {
  const items = [
    { ingredientId: 'onion', name: 'Onion', unit: 'kg', reorderLevel: 0 },
    { ingredientId: 'paneer', name: 'Paneer', unit: 'kg', reorderLevel: 0 },
  ] as unknown as StockItem[];

  it('says to write an amount when Save is tapped with none', async () => {
    const { getByRole, findByText } = wrap(
      <LevelsStep items={items} onDone={vi.fn()} onSkip={vi.fn()} />,
    );
    fireEvent.click(getByRole('button', { name: /Save warnings/ }));
    expect(await findByText('Write at least one amount, or skip this step.')).toBeTruthy();
  });

  it('names the items whose amount is not a number of 0 or more', async () => {
    const onDone = vi.fn();
    const { getByLabelText, getByRole, findByText } = wrap(
      <LevelsStep items={items} onDone={onDone} onSkip={vi.fn()} />,
    );
    fireEvent.change(getByLabelText(/^Onion/), { target: { value: '-2' } });
    fireEvent.change(getByLabelText(/^Paneer/), { target: { value: '2' } });
    fireEvent.click(getByRole('button', { name: /Save warnings/ }));
    expect(await findByText('Use a number of 0 or more for Onion.')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
});
