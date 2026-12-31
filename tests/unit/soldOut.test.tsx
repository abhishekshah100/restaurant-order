import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { SoldOutSheet } from '@/components/admin/home/SoldOutSheet';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { KitchenStock } from '@/components/kitchen/stock/KitchenStock';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { DishAvailability } from '@/types/menu';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * Sold out in fewer taps (batch 1b): the switch marks a dish sold out at once, with Undo and
 * Until… in the message; a list narrowed to a few marks them together, one Undo for all; a dish
 * the server refuses is named and shown as it was; the home sheet marks the dish tapped.
 */

const sent: { slug: string; availability: DishAvailability }[] = [];
const refused = new Set<string>();
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return {
    api: {
      ...api,
      setDishAvailability: (
        _token: string,
        _branch: string,
        slug: string,
        { availability }: { availability: DishAvailability },
      ) => {
        sent.push({ slug, availability });
        return refused.has(slug) ? Promise.reject(new ApiError(409, 'x')) : Promise.resolve({});
      },
    },
  };
});
// The menu read again: not here, so what the change itself shows is what's checked.
vi.mock('@/api/refreshAfter', async (original) => ({
  ...(await original<object>()),
  refreshAfter: () => Promise.resolve(),
}));
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
// jsdom has no ResizeObserver (the dialogs' scroll hints watch their size).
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
  permissions: ['menu.availability.update'],
  features: [],
} as unknown as AdminBranch;
const menu = testMenu();
/** The starters on the menu (one more is sold out already). */
const starters = menu.dishesIn('starters').filter((d) => d.availability.status === 'available');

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
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const isOn = (dish: string) =>
  screen.getByLabelText(`${dish} on the menu`).getAttribute('aria-checked') === 'true';
/** The message on screen, once it says this. */
const said = async (text: string | RegExp) => {
  const message = await within(screen.getByRole('status')).findByText(text);
  return within(message.parentElement as HTMLElement);
};

beforeEach(() => {
  sent.length = 0;
  refused.clear();
});

describe('the switch', () => {
  it('marks a dish sold out in one tap, and Undo puts it back', async () => {
    show(<KitchenStock />);
    fireEvent.click(screen.getByLabelText('Dahi Kebab on the menu'));
    const message = await said('Dahi Kebab is sold out');
    expect(isOn('Dahi Kebab')).toBe(false);
    expect(sent).toEqual([{ slug: 'dahi-kebab', availability: { status: 'sold-out' } }]);
    fireEvent.click(message.getByRole('button', { name: 'Undo' }));
    await said('Dahi Kebab is back as it was');
    expect(isOn('Dahi Kebab')).toBe(true);
    expect(sent.at(-1)).toEqual({ slug: 'dahi-kebab', availability: { status: 'available' } });
  });

  it('offers Until… for a time or the rest of today', async () => {
    show(<KitchenStock />);
    fireEvent.click(screen.getByLabelText('Dahi Kebab on the menu'));
    const message = await said('Dahi Kebab is sold out');
    fireEvent.click(message.getByRole('button', { name: 'Until…' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Dahi Kebab' }));
    expect(dialog.getByRole('radio', { name: /^Sold out until/ })).toBeChecked();
    fireEvent.click(dialog.getByRole('radio', { name: /^Off for today/ }));
    fireEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await said('Dahi Kebab is off for today');
    expect(sent.at(-1)?.availability).toEqual({ status: 'unavailable-today' });
  });

  it('shows the dish as it was when the server refuses', async () => {
    refused.add('dahi-kebab');
    show(<KitchenStock />);
    fireEvent.click(screen.getByLabelText('Dahi Kebab on the menu'));
    await said("Couldn't update the menu. Try again.");
    expect(isOn('Dahi Kebab')).toBe(true);
  });
});

describe('several at once', () => {
  const open = () => {
    show(<KitchenStock />);
    // Only over a list narrowed down, so never the whole menu by accident.
    expect(screen.queryByRole('button', { name: /^Mark \d+ sold out/ })).toBeNull();
    const station = menu.getCategory('starters');
    fireEvent.click(button(station?.shortName ?? station?.name ?? ''));
    fireEvent.click(button(`Mark ${starters.length} sold out`));
    return within(screen.getByRole('dialog', { name: 'Mark sold out' }));
  };

  it('marks a station’s dishes together, any left out, with one Undo', async () => {
    const dialog = open();
    const [out, ...rest] = starters;
    fireEvent.click(dialog.getByRole('checkbox', { name: new RegExp(out!.name) }));
    fireEvent.click(dialog.getByRole('button', { name: `Mark ${rest.length} sold out` }));
    expect(screen.queryByRole('dialog')).toBeNull();
    const message = await said(`${rest.length} dishes are sold out`);
    expect(sent.map((s) => s.slug).sort()).toEqual(rest.map((d) => d.slug).sort());
    expect(isOn(out!.name)).toBe(true);
    expect(rest.some((d) => isOn(d.name))).toBe(false);
    fireEvent.click(message.getByRole('button', { name: 'Undo' }));
    await said(`${rest.length} dishes are back as they were`);
    expect(starters.every((d) => isOn(d.name))).toBe(true);
    expect(sent).toHaveLength(rest.length * 2);
  });

  it('can take them off for the rest of today, and puts several back', async () => {
    const dialog = open();
    fireEvent.click(dialog.getByRole('button', { name: 'Rest of today' }));
    fireEvent.click(dialog.getByRole('button', { name: `Mark ${starters.length} sold out` }));
    await said(`${starters.length} dishes are off for today`);
    expect(new Set(sent.map((s) => s.availability.status))).toEqual(new Set(['unavailable-today']));
    // With the one that was sold out before.
    const all = starters.length + 1;
    fireEvent.click(button(`Put ${all} back`));
    const back = within(screen.getByRole('dialog', { name: 'Put back on the menu' }));
    fireEvent.click(back.getByRole('button', { name: 'Untick all' }));
    expect(back.getByRole('button', { name: 'Put 0 back' })).toBeDisabled();
    fireEvent.click(back.getByRole('button', { name: 'Tick all' }));
    fireEvent.click(back.getByRole('button', { name: `Put ${all} back` }));
    const message = await said(`${all} dishes are back on the menu`);
    expect(starters.every((d) => isOn(d.name))).toBe(true);
    // Undo gives each its own state back: off today, or back at 8 PM.
    fireEvent.click(message.getByRole('button', { name: 'Undo' }));
    await said(`${all} dishes are back as they were`);
    expect(sent.slice(-all).find((s) => s.slug === 'chicken-malai-tikka')?.availability).toEqual({
      status: 'sold-out',
      backAt: '8 PM',
    });
    expect(sent.at(-1)?.availability.status).toBe('unavailable-today');
  });

  it('names a dish the server refused, and shows it as it was', async () => {
    refused.add(starters[1]!.slug);
    const dialog = open();
    fireEvent.click(dialog.getByRole('button', { name: `Mark ${starters.length} sold out` }));
    await said(
      `${starters.length - 1} dishes are sold out. Couldn't change: ${starters[1]!.name}. Try again.`,
    );
    expect(isOn(starters[1]!.name)).toBe(true);
    expect(isOn(starters[0]!.name)).toBe(false);
  });
});

describe('Mark sold out on the home', () => {
  const onChange = vi.fn();
  const onOpen = vi.fn();
  const onClose = vi.fn();
  beforeEach(() => {
    onChange.mockClear();
    onOpen.mockClear();
    onClose.mockClear();
    show(<SoldOutSheet onChange={onChange} onOpen={onOpen} onClose={onClose} />);
  });

  it('marks the dish tapped and closes', () => {
    fireEvent.click(button('Mark Dahi Kebab sold out'));
    expect(onClose).toHaveBeenCalled();
    expect(onChange.mock.calls[0]![0].map((d: { slug: string }) => d.slug)).toEqual(['dahi-kebab']);
    expect(onChange.mock.calls[0]![1]).toEqual({ status: 'sold-out' });
  });

  it('marks all a search finds together', async () => {
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'paneer' } });
    const found = menu.dishes.filter((d) => d.name.toLowerCase().includes('paneer'));
    expect(found.length).toBeGreaterThan(1);
    fireEvent.click(button(`Mark ${found.length} sold out`));
    await waitFor(() => expect(screen.getAllByRole('checkbox')).toHaveLength(found.length));
    fireEvent.click(button(`Mark ${found.length} sold out`));
    expect(onChange.mock.calls[0]![0]).toHaveLength(found.length);
    expect(onClose).toHaveBeenCalled();
  });
});
