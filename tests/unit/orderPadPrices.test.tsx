import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { branchMenuQuery } from '@/api/queries';
import { OrderPad } from '@/components/admin/orderPad/OrderPad';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { defaultConfig } from '@/lib/cartLine';
import type { AdminBranch } from '@/types/admin';
import type { Dish } from '@/types/menu';
import type { OrderItem } from '@/types/order';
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

const pad = (
  <ToastProvider>
    <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
      <OrderPad
        target={{
          kind: 'edit',
          table: 4,
          order: { id: 'BLR-001', customerName: 'Asha' },
          round: { number: 1, items: [ordered] },
        }}
        onClose={() => {}}
      />
    </AdminWorkspaceProvider>
  </ToastProvider>
);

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
