import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { IngredientDialog } from '@/components/admin/inventory/IngredientDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { Dialog } from '@/components/ui';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Inventory made simple, E2: a new item and what there is of it now go in one form (its warn
 * levels then set themselves), and a dialog opened from another closes alone on Esc.
 */

const create = vi.fn();
vi.mock('@/api/mutations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/mutations')>()),
  useCreateIngredient: () => ({ mutate: create, isPending: false }),
}));

const region = testBranch('ktm-thamel');
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['inventory.manage'],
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

describe('a new item in one form', () => {
  it('sends what there is now and its price as its opening stock', async () => {
    create.mockClear();
    const { findByLabelText, getByLabelText, getByRole } = wrap(
      <IngredientDialog categories={[]} ingredients={[]} onClose={vi.fn()} />,
    );
    fireEvent.change(await findByLabelText(/^Name/), { target: { value: 'Rice' } });
    fireEvent.change(getByLabelText(/^How much now/), { target: { value: '20' } });
    fireEvent.change(getByLabelText(/^Price/), { target: { value: '80' } });
    fireEvent.click(getByRole('button', { name: /Add ingredient/ }));
    expect(create).toHaveBeenCalledTimes(1);
    const body = (create.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
    expect(body).toMatchObject({ name: 'Rice', opening: { quantity: 20, cost: 80 } });
    expect(body).not.toHaveProperty('reorderLevel');
  });

  it('sends no opening stock when how much is left empty', async () => {
    create.mockClear();
    const { findByLabelText, getByRole } = wrap(
      <IngredientDialog categories={[]} ingredients={[]} onClose={vi.fn()} />,
    );
    fireEvent.change(await findByLabelText(/^Name/), { target: { value: 'Salt' } });
    fireEvent.click(getByRole('button', { name: /Add ingredient/ }));
    const body = (create.mock.calls[0]?.[0] as { body: Record<string, unknown> }).body;
    expect(body).not.toHaveProperty('opening');
  });
});

describe('a dialog opened from a dialog', () => {
  function Nested({ outer, inner }: { outer: () => void; inner: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <Dialog open onClose={outer} title="Order">
        <button type="button" onClick={() => setOpen(true)}>
          New supplier
        </button>
        {open && (
          <Dialog open onClose={inner} title="Supplier">
            <p>Their name</p>
          </Dialog>
        )}
      </Dialog>
    );
  }

  it('closes alone on Esc', async () => {
    const outer = vi.fn();
    const inner = vi.fn();
    const { findByRole, findByText } = wrap(<Nested outer={outer} inner={inner} />);
    fireEvent.click(await findByRole('button', { name: 'New supplier' }));
    await findByText('Their name');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });
});
