import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { CategoriesDialog } from '@/components/admin/menu/CategoriesDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { createMenuCatalog } from '@/lib/menu';
import type { AdminBranch } from '@/types/admin';
import type { Category, MenuData } from '@/types/menu';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Menu › Categories: a branch with one category (a new branch's first) lists it like any other,
 * so it can be seen and renamed; it has no Delete, since the last category stays. Each row shows
 * its drinks tick, which can be changed and saved.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['menu.manage'],
} as unknown as AdminBranch;

// The dialog watches its size; jsdom has no ResizeObserver.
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

const category = (id: string, name: string, unit: Category['unit'] = 'dishes'): Category => ({
  id,
  name,
  description: '',
  unit,
});

const DRINKS = 'These are drinks (counted as drinks on the menu)';

const renderCategories = (categories: Category[]) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <CategoriesDialog
            menu={createMenuCatalog({
              categories,
              dishes: [],
              chefsPicks: [],
            } as unknown as MenuData)}
            onClose={() => {}}
          />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

describe('menu categories dialog', () => {
  it('lists a single category by name, without Delete', async () => {
    const { findByDisplayValue, getAllByRole, queryByRole } = renderCategories([
      category('beverages', 'Beverages', 'drinks'),
    ]);
    expect(await findByDisplayValue('Beverages')).toBeTruthy();
    expect(queryByRole('button', { name: 'Delete' })).toBeNull();
    // Its drinks tick shows as saved; Add a category has its own, unticked.
    const ticks = getAllByRole('checkbox', { name: DRINKS }) as HTMLInputElement[];
    expect(ticks.map((c) => c.checked)).toEqual([true, false]);
  });

  it('offers Delete on each category when there are two', async () => {
    const { findByDisplayValue, getAllByRole } = renderCategories([
      category('beverages', 'Beverages'),
      category('mains', 'Mains'),
    ]);
    expect(await findByDisplayValue('Mains')).toBeTruthy();
    expect(getAllByRole('button', { name: 'Delete' })).toHaveLength(2);
  });

  it('asks for a name when Add is tapped with the box empty', async () => {
    const { findByRole, findByText, queryByText } = renderCategories([
      category('beverages', 'Beverages', 'drinks'),
    ]);
    expect(queryByText('Enter a category name.')).toBeNull();
    fireEvent.click(await findByRole('button', { name: 'Add' }));
    expect(await findByText('Enter a category name.')).toBeTruthy();
  });

  it('shows Save once a drinks tick is changed', async () => {
    const { findAllByRole, queryByRole, getByRole } = renderCategories([
      category('beverages', 'Beverages', 'drinks'),
    ]);
    expect(queryByRole('button', { name: /Save categories/ })).toBeNull();
    fireEvent.click((await findAllByRole('checkbox', { name: DRINKS }))[0]!);
    expect(getByRole('button', { name: /Save categories/ })).toBeTruthy();
  });
});
