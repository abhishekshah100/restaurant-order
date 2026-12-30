import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SendTransferDialog } from '@/components/admin/inventory/SendTransferDialog';
import { StockEntryDialog } from '@/components/admin/inventory/StockEntryDialog';
import { OrderDialog } from '@/components/admin/purchasing/OrderDialog';
import { ReceiveDialog } from '@/components/admin/purchasing/ReceiveDialog';
import { SupplierDialog } from '@/components/admin/purchasing/SupplierDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { Ingredient, StockItem } from '@/types/inventory';
import type { Supplier } from '@/types/purchasing';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The lines of the stock and buying windows: an item, how much, and in what (the item's unit,
 * another of its measure, or a pack). What each window sends is what was picked.
 */

const ingredient = (id: string, name: string, over: Partial<Ingredient> = {}): Ingredient => ({
  id,
  name,
  categoryId: null,
  unit: 'kg',
  packs: [],
  tracked: true,
  ...over,
});
const ingredients = [
  ingredient('rice', 'Rice', { packs: [{ id: 'p1', name: 'Sack', quantity: 25 }] }),
  ingredient('oil', 'Oil', { unit: 'l' as Ingredient['unit'] }),
  ingredient('salt', 'Salt'),
];
const stock = ingredients.map(
  (i) =>
    ({ ingredientId: i.id, name: i.name, unit: i.unit, onHand: 40, openingDue: true }) as StockItem,
);
const supplier: Supplier = {
  id: 's1',
  name: 'Sharma Traders',
  items: [
    {
      ingredientId: 'rice',
      name: 'Rice',
      pack: { name: 'Sack', size: 25, unit: 'kg' },
      price: 1500,
      preferred: true,
    },
  ],
} as unknown as Supplier;

const sent: unknown[] = [];
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  const taken = (_token: string, _branch: string, ...body: unknown[]) => {
    const { entryId: _, ...rest } = body.at(-1) as { entryId?: string };
    sent.push(Array.isArray(body.at(-1)) ? body.at(-1) : rest);
    return Promise.resolve({ ...supplier, number: 1, lines: [], items: [] });
  };
  return {
    api: {
      ...api,
      ingredients: () => Promise.resolve({ ingredients, categories: [] }),
      inventoryStock: () => Promise.resolve({ items: stock }),
      suppliers: () => Promise.resolve({ suppliers: [supplier] }),
      purchaseOrders: () => Promise.resolve({ orders: [] }),
      sendTransfer: taken,
      openingStock: taken,
      wasteStock: taken,
      createPurchaseOrder: taken,
      receive: taken,
      setSupplierItems: taken,
    },
  };
});
vi.mock('@/api/refreshAfter', async (original) => ({
  ...(await original<object>()),
  refreshAfter: () => Promise.resolve(),
}));
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Element.prototype.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: [
    'inventory.view',
    'inventory.manage',
    'inventory.waste',
    'purchase.manage',
    'purchase.receive',
  ],
  features: ['inventory', 'inventoryAdvanced'],
} as unknown as AdminBranch;
const onClose = vi.fn();
const show = (ui: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {ui}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
type In = ReturnType<typeof within> | typeof screen;
/** Opens a dropdown and says what it offers; `name` picks one. */
const choose = (label: string, name?: string, where: In = screen) => {
  fireEvent.click(where.getByRole('combobox', { name: label }));
  const names = screen.getAllByRole('option').map((o) => o.textContent);
  if (name) fireEvent.click(screen.getByRole('option', { name }));
  else fireEvent.click(where.getByRole('combobox', { name: label }));
  return names;
};
const type = (label: string | RegExp, value: string, where: In = screen) =>
  fireEvent.change(where.getByLabelText(label), { target: { value } });
const lines = () => screen.getAllByRole('group').filter((g) => g.tagName === 'FIELDSET');
const line = (n: number) => within(lines()[n]!);

beforeEach(() => {
  sent.length = 0;
  onClose.mockClear();
});

describe('sending stock to another branch', () => {
  it('sends each line in what was picked, and offers an item once', async () => {
    show(<SendTransferDialog branches={[{ id: 'b2', name: 'Patan' }]} onClose={onClose} />);
    await screen.findByRole('button', { name: 'Add another item' });
    press(/^Send/);
    expect(line(0).getByText('Pick an ingredient.')).toBeTruthy();
    expect(line(0).queryByRole('button', { name: 'Remove this item' })).toBeNull();
    expect(sent).toEqual([]);

    choose('Ingredient', 'Rice', line(0));
    expect(line(0).getByText('Now: 40 kg')).toBeTruthy();
    expect(choose('Unit', undefined, line(0))).toEqual(['g', 'kg', 'Sack (25 kg)']);
    choose('Unit', 'Sack (25 kg)', line(0));
    type('How much', '2', line(0));
    press('Add another item');
    expect(choose('Ingredient', undefined, line(1))).not.toContain('Rice');
    choose('Ingredient', 'Salt', line(1));
    choose('Unit', 'g', line(1));
    type('How much', '500', line(1));
    press('Add another item');
    fireEvent.click(line(2).getByRole('button', { name: 'Remove this item' }));
    press(/^Send/);
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent).toEqual([
      {
        toBranchId: 'b2',
        lines: [
          { ingredientId: 'rice', quantity: 2, packId: 'p1' },
          { ingredientId: 'salt', quantity: 500, unit: 'g' },
        ],
      },
    ]);
  });
});

describe('stock entry', () => {
  it('opening stock: the quantity in packs, and its cost', async () => {
    show(<StockEntryDialog kind="opening" ingredientIds={['rice', 'salt']} onClose={onClose} />);
    await screen.findAllByRole('combobox', { name: 'Ingredient' });
    expect(line(0).queryByText('Now: 40 kg')).toBeNull();
    choose('Unit', 'Sack (25 kg)', line(0));
    type('How much', '1', line(0));
    type(/^Price/, '60', line(0));
    fireEvent.click(line(1).getByRole('button', { name: 'Remove this item' }));
    expect(line(0).queryByRole('button', { name: 'Remove this item' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent).toEqual([
      { lines: [{ ingredientId: 'rice', packId: 'p1', quantity: 1, cost: 60 }] },
    ]);
  });

  it('wastage: the own unit isn’t named, and what is on hand is said', async () => {
    show(<StockEntryDialog kind="wastage" onClose={onClose} />);
    await screen.findByRole('combobox', { name: 'Ingredient' });
    choose('Ingredient', 'Salt', line(0));
    expect(line(0).getByText('Now: 40 kg')).toBeTruthy();
    choose('Unit', 'g', line(0));
    choose('Unit', 'kg', line(0));
    type('How much', '3', line(0));
    fireEvent.click(line(0).getByRole('radio', { name: 'Expired' }));
    fireEvent.click(screen.getByRole('button', { name: /^(Save|Record)/ }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent).toEqual([{ lines: [{ ingredientId: 'salt', quantity: 3, reason: 'expired' }] }]);
  });
});

describe('buying something not on the supplier’s list', () => {
  it('orders it in what was picked', async () => {
    show(<OrderDialog supplierId="s1" onReceive={() => {}} onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add something not on their list' }));
    // What the supplier sells is on their list already.
    expect(choose('Ingredient', undefined, line(0))).toEqual(['Oil', 'Salt']);
    choose('Ingredient', 'Salt', line(0));
    expect(choose('Pack', undefined, line(0))).toEqual(['kg', 'g']);
    choose('Pack', 'g', line(0));
    type('Quantity', '750', line(0));
    press(/^Save order|^Save$/);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      supplierId: 's1',
      lines: [{ ingredientId: 'salt', unit: 'g', quantity: 750 }],
    });
  });

  it('receives it in packs', async () => {
    show(<ReceiveDialog onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: /without an order/i }));
    choose('Who did you buy from?', 'Sharma Traders');
    fireEvent.click(screen.getByRole('button', { name: 'Add something not on their list' }));
    expect(choose('Ingredient', undefined, line(0))).toEqual(['Rice', 'Oil', 'Salt']);
    choose('Ingredient', 'Rice', line(0));
    expect(choose('Pack', undefined, line(0))).toEqual(['kg', 'Sack (25 kg)', 'g']);
    choose('Pack', 'Sack (25 kg)', line(0));
    type(/^Quantity|came/i, '2', line(0));
    press('Save delivery');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      supplierId: 's1',
      lines: [{ ingredientId: 'rice', packId: 'p1', quantity: 2 }],
    });
  });
});

describe('what a supplier sells', () => {
  it('keeps the pack it has until another is picked', async () => {
    show(<SupplierDialog supplier={supplier} pane="items" onSaved={() => {}} onClose={onClose} />);
    await screen.findByRole('combobox', { name: 'Comes in' });
    expect(choose('Comes in')).toEqual(['Sack (25 kg)', 'Sack (25 kg)', 'g', 'kg']);
    choose('Comes in', 'kg');
    press(/^Save/);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual([{ ingredientId: 'rice', unit: 'kg', price: 1500, preferred: true }]);
  });
});
