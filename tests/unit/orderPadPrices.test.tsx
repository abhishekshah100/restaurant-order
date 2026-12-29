import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { branchMenuQuery } from '@/api/queries';
import { OrderPad } from '@/components/admin/orderPad/OrderPad';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { defaultConfig } from '@/lib/cartLine';
import type { AdminBranch } from '@/types/admin';
import type { Dish, MenuData } from '@/types/menu';
import type { OrderItem } from '@/types/order';
import type { ManualDiscount } from '@/types/promotion';
import { ApiTestProvider, createApiState, testBranch, testMenu } from '../apiState';

/*
 * Changing a round on the order pad after the menu's prices moved: the amount on Save is what the
 * bill will be (the server keeps what was ordered at its price; ADR-124).
 */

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
  permissions: ['orders.manage'],
  features: [],
} as unknown as AdminBranch;
const kebab = testMenu().getDish('dahi-kebab') as Dish;

/** Two Dahi Kebab ordered at ₹250 each; the menu says ₹289 now. */
const ordered = {
  dishSlug: kebab.slug,
  name: kebab.name,
  veg: true,
  quantity: 2,
  unitPrice: 250,
  details: [],
  config: defaultConfig(kebab),
} as OrderItem;

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const save = () => screen.getByRole('button', { name: /^Save changes/ }).textContent;

const complaint: ManualDiscount = {
  kind: 'manual',
  id: 'd1',
  scope: 'item',
  item: { round: 1, position: 0, name: kebab.name },
  percent: 50,
  reason: 'complaint',
  at: '2026-12-29T12:00:00Z',
  amount: 250,
};

const padFor = (order: object = {}) => (
  <ToastProvider>
    <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
      <OrderPad
        target={{
          kind: 'edit',
          table: 4,
          order: { id: 'BLR-001', customerName: 'Asha', ...order },
          round: { number: 1, items: [ordered] },
        }}
        onClose={() => {}}
      />
    </AdminWorkspaceProvider>
  </ToastProvider>
);
const pad = padFor();

describe('changing a round on the order pad', () => {
  it('keeps the ordered price, says so, and charges today’s only for more', () => {
    render(<ApiTestProvider>{pad}</ApiTestProvider>);
    // 500 and 5% GST.
    expect(save()).toContain('₹525');
    expect(screen.getByText('Ordered at ₹250. Now ₹289.')).toBeTruthy();
    press('Add one Dahi Kebab');
    // 500 + 289 = 789, with GST 828.45.
    expect(save()).toContain('₹828');
    expect(screen.getByText('2 at ₹250, 1 at ₹289')).toBeTruthy();
    press('Remove one Dahi Kebab');
    press('Remove one Dahi Kebab');
    expect(save()).toMatch(/₹26[23]/);
  });

  it('keeps a discount on its plates, none on more of them, and says when it comes off', () => {
    render(<ApiTestProvider>{padFor({ discounts: [complaint] })}</ApiTestProvider>);
    // Half of 500, and 5% GST.
    expect(save()).toMatch(/₹26[23]/);
    expect(screen.getByText('50% discount')).toBeTruthy();
    expect(screen.getByText('Discount (sorry for the trouble)')).toBeTruthy();
    expect(screen.queryByText(/whole bill/)).toBeNull();
    press('Add one Dahi Kebab');
    // 250 + 289 = 539, with GST 565.95.
    expect(save()).toContain('₹566');
    expect(screen.getByText('50% discount on 2')).toBeTruthy();
    for (let i = 0; i < 3; i++) press('Remove one Dahi Kebab');
    expect(screen.getByText(`The discount on ${kebab.name} comes off.`)).toBeTruthy();
  });

  it('keeps a dish sold out since, and lets nobody add more of it', () => {
    const state = createApiState();
    const { queryKey } = branchMenuQuery(region.id);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    hydrate(client, state);
    const data = client.getQueryData(queryKey) as MenuData;
    client.setQueryData(queryKey, {
      ...data,
      dishes: data.dishes.map((d) =>
        d.slug === kebab.slug ? { ...d, availability: { status: 'sold-out' as const } } : d,
      ),
    });
    render(<QueryClientProvider client={client}>{pad}</QueryClientProvider>);
    const more = () =>
      screen.getByRole<HTMLButtonElement>('button', { name: 'Add one Dahi Kebab' });
    expect(save()).toContain('₹525');
    expect(screen.getByText(/^Not available now/)).toBeTruthy();
    expect(screen.queryByText(/so it comes off/)).toBeNull();
    expect(more().disabled).toBe(true);
    press('Remove one Dahi Kebab');
    expect(more().disabled).toBe(false);
    press('Add one Dahi Kebab');
    expect(save()).toContain('₹525');
    expect(more().disabled).toBe(true);
  });

  it('says a discount on the whole bill is not in the amount', () => {
    const { item: _item, ...whole } = { ...complaint, scope: 'bill' as const };
    render(<ApiTestProvider>{padFor({ discounts: [whole] })}</ApiTestProvider>);
    expect(save()).toContain('₹525');
    expect(screen.getByText(/^The discount on the whole bill isn't in this amount/)).toBeTruthy();
  });

  it('waits for the menu: opened before it is in, the round would look empty', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    hydrate(client, createApiState());
    const { queryKey } = branchMenuQuery(region.id);
    const menu = client.getQueryData(queryKey);
    client.removeQueries({ queryKey });
    render(<QueryClientProvider client={client}>{pad}</QueryClientProvider>);
    expect(screen.queryByRole('dialog')).toBeNull();
    client.setQueryData(queryKey, menu);
    expect((await screen.findByRole('button', { name: /^Save changes/ })).textContent).toContain(
      '₹525',
    );
  });
});
