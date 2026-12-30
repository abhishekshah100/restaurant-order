import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AdminCartSuggestions, AdminSearchSuggestions } from '@/api/contracts';
import { SearchSuggestionsDialog } from '@/components/admin/menu/SearchSuggestionsDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * Menu › Suggestions: dishes pinned and unpinned on both tabs (Search takes 4, Cart 3), what's
 * sent on Save, and a read that failed.
 */

const search: AdminSearchSuggestions = {
  trending: {
    auto: true,
    pins: [{ slug: 'paneer-tikka', name: 'Paneer Tikka', showing: false }],
    showing: [{ slug: 'dahi-kebab', name: 'Dahi Kebab', source: 'today', count: 3 }],
  },
  popular: { auto: true, words: ['Mocktails'], showing: [{ term: 'Mocktails', source: 'word' }] },
};
const cart: AdminCartSuggestions = {
  enabled: true,
  categories: [],
  pins: [
    { slug: 'paneer-tikka', name: 'Paneer Tikka', showing: true },
    { slug: 'dahi-kebab', name: 'Dahi Kebab', showing: true },
  ],
  preview: {
    dish: 'paneer-tikka',
    dishes: [{ slug: 'dahi-kebab', name: 'Dahi Kebab', source: 'menu' }],
  },
};

const sent: unknown[] = [];
let read: () => Promise<unknown> = () => Promise.resolve(search);
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return {
    api: {
      ...api,
      adminSearchSuggestions: () => read(),
      adminCartSuggestions: () => Promise.resolve(cart),
      updateSearchSuggestions: (_token: string, _branch: string, body: unknown) => {
        sent.push(body);
        return Promise.resolve(search);
      },
      updateCartSuggestions: (_token: string, _branch: string, body: unknown) => {
        sent.push(body);
        return Promise.resolve(cart);
      },
    },
  };
});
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

// The tabs scroll the chosen one into view; jsdom can't.
Element.prototype.scrollTo = () => {};

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['menu.manage'],
  features: [],
} as unknown as AdminBranch;
const onClose = vi.fn();

const open = () =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <SearchSuggestionsDialog menu={testMenu()} onClose={onClose} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const picker = () => screen.getByRole('combobox', { name: 'Dish to pin' });
/** The dishes the picker offers (it stays open). */
const offered = () => {
  fireEvent.click(picker());
  return screen.getAllByRole('option').map((o) => o.textContent);
};
const pick = (name: string) => {
  offered();
  fireEvent.click(screen.getByRole('option', { name }));
  press('Pin');
};
const others = testMenu().dishes.filter((d) => !['paneer-tikka', 'dahi-kebab'].includes(d.slug));
const slugs = (count: number) => others.slice(0, count).map((d) => d.slug);

beforeEach(() => {
  sent.length = 0;
  read = () => Promise.resolve(search);
  onClose.mockClear();
});

describe('Suggestions › Search', () => {
  it('pins and unpins dishes, up to 4, and saves them with the words', async () => {
    open();
    const unpin = await screen.findByRole('button', { name: 'Unpin Paneer Tikka' });
    const row = within(unpin.closest('li')!);
    expect(row.getByText("Hidden: can't be ordered now")).toBeTruthy();
    expect(screen.getByText('Ordered 3 times today')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);

    // A pinned dish isn't offered again; Pin without one says so.
    const names = offered();
    expect(names).toContain('Dahi Kebab');
    expect(names).not.toContain('Paneer Tikka');
    fireEvent.click(picker());
    expect(screen.queryByText('Choose a dish to pin.')).toBeNull();
    press('Pin');
    expect(screen.getByText('Choose a dish to pin.')).toBeTruthy();

    for (const dish of others.slice(0, 3)) pick(dish.name);
    expect(screen.getByText('4 dishes pinned: unpin one to pin another.')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Dish to pin' })).toBeNull();
    expect(screen.getAllByText('Save to see your changes here.')).toHaveLength(2);

    press('Unpin Paneer Tikka');
    expect(picker()).toHaveTextContent('Choose a dish to pin');
    press('Save');
    await screen.findByText('Search suggestions saved');
    expect(sent).toEqual([
      {
        trending: { auto: true, pins: slugs(3) },
        popular: { auto: true, words: ['Mocktails'] },
      },
    ]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it('says so when the read failed, and tries again', async () => {
    read = () => Promise.reject(new Error('down'));
    open();
    await screen.findByText("We couldn't load the search suggestions.", {}, { timeout: 5000 });
    read = () => Promise.resolve(search);
    press('Try again');
    expect(await screen.findByRole('button', { name: 'Unpin Paneer Tikka' })).toBeTruthy();
  });
});

describe('Suggestions › Cart', () => {
  it('pins up to 3, picks categories, and saves', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Cart' }));
    await screen.findByRole('button', { name: 'Unpin Dahi Kebab' });
    expect(screen.queryByText("Hidden: can't be ordered now")).toBeNull();
    expect(screen.getByText('From the menu')).toBeTruthy();
    press('Pin');
    expect(screen.getByText('Choose a dish to pin.')).toBeTruthy();
    pick(others[0]!.name);
    expect(screen.getByText('3 dishes pinned: unpin one to pin another.')).toBeTruthy();
    const [first] = testMenu().categories;
    press(first!.name);
    press('Save');
    await screen.findByText('Search suggestions saved');
    expect(sent).toEqual([
      {
        enabled: true,
        categories: [first!.id],
        pins: ['paneer-tikka', 'dahi-kebab', ...slugs(1)],
      },
    ]);
  });
});
