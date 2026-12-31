import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { ApiErrorBody, ChangePricesRequest, DishInput } from '@/api/contracts';
import { ChangePrices } from '@/components/admin/menu/ChangePrices';
import { DishEditor } from '@/components/admin/menu/DishEditor';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { Dish } from '@/types/menu';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * Menu › Change prices: a percentage or typed prices, some left alone, saved together; asked once
 * more about a wild one; a colleague's change named with nothing lost; put back. And the dish
 * editor, when a price changed while it was open.
 */

const sent: ChangePricesRequest['prices'][] = [];
const dishes: DishInput[] = [];
let answer: () => Promise<unknown> = () => Promise.resolve({});
const refuse = (body: ApiErrorBody) => () => Promise.reject(new ApiError(409, 'x', body));
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return {
    api: {
      ...api,
      changePrices: (_token: string, _branch: string, body: ChangePricesRequest) => {
        sent.push(body.prices);
        return answer();
      },
      updateDish: (_token: string, _branch: string, _slug: string, body: DishInput) => {
        dishes.push(body);
        return answer();
      },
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

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['menu.manage'],
  features: [],
} as unknown as AdminBranch;
const menu = testMenu();
const some = (...slugs: string[]) => slugs.map((slug) => menu.getDish(slug) as Dish);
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
const open = (...slugs: string[]) =>
  show(<ChangePrices menu={menu} dishes={some(...slugs)} onClose={onClose} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const box = (dish: string) => screen.getByLabelText<HTMLInputElement>(`New price of ${dish}`);
const typeIn = (dish: string, value: string) => fireEvent.change(box(dish), { target: { value } });

beforeEach(() => {
  sent.length = 0;
  dishes.length = 0;
  onClose.mockClear();
  answer = () => Promise.resolve({});
});

const TIKKA = ['Paneer Tikka, Half · 6 pcs', 'Paneer Tikka, Full · 10 pcs'];

describe('the Change prices window', () => {
  it('raises every price, sizes too, from the price on the menu each time', async () => {
    open('paneer-tikka', 'dahi-kebab');
    expect(button('No price changed yet')).toHaveProperty('disabled', true);
    press('+10%');
    press('+5%');
    // 329, 549 and 289, to the nearest 1 (they don't all end in 0 or 5).
    expect([box(TIKKA[0]!).value, box(TIKKA[1]!).value, box('Dahi Kebab').value]).toEqual([
      '345',
      '576',
      '303',
    ]);
    press('10');
    expect(box('Dahi Kebab').value).toBe('300');
    press('Save 3 prices');
    await screen.findByText('3 prices changed');
    expect(sent).toEqual([
      [
        { dish: 'paneer-tikka', size: 'half', was: 329, price: 350 },
        { dish: 'paneer-tikka', size: 'full', was: 549, price: 580 },
        { dish: 'dahi-kebab', was: 289, price: 300 },
      ],
    ]);

    press('Put the old prices back');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sent[1]).toEqual([
      { dish: 'paneer-tikka', size: 'half', was: 350, price: 329 },
      { dish: 'paneer-tikka', size: 'full', was: 580, price: 549 },
      { dish: 'dahi-kebab', was: 300, price: 289 },
    ]);
  });

  it('lowers by an amount; says when that is too little to change a price', () => {
    open('dahi-kebab');
    press('Other');
    press('Lower');
    press(region.currency.symbol);
    fireEvent.change(screen.getByLabelText('By how much'), { target: { value: '20' } });
    expect(box('Dahi Kebab').value).toBe('269');
    fireEvent.change(screen.getByLabelText('By how much'), { target: { value: '0.2' } });
    expect(box('Dahi Kebab').value).toBe('289');
    expect(screen.getByText(/Too small a change/)).toBeTruthy();
  });

  it('keeps a typed price when the percentage changes, and leaves unticked dishes alone', async () => {
    open('paneer-tikka', 'dahi-kebab', 'dal-makhani');
    typeIn('Dahi Kebab', '310');
    press('+5%');
    press('+10%');
    expect(box('Dahi Kebab').value).toBe('310');
    fireEvent.click(screen.getByLabelText('Paneer Tikka'));
    expect(box(TIKKA[0]!)).toMatchObject({ value: '329', disabled: true });
    const starters = screen.getByLabelText<HTMLInputElement>(/^All of .*Starters/);
    expect(starters.indeterminate).toBe(true);
    press('Save 2 prices');
    await screen.findByText('2 prices changed');
    expect(sent[0]!.map((p) => [p.dish, p.price])).toEqual([
      ['dahi-kebab', 310],
      ['dal-makhani', 329],
    ]);
  });

  it('refuses what is no price, and an emptied box goes back', () => {
    open('dahi-kebab', 'dal-makhani');
    typeIn('Dahi Kebab', '0');
    press(/^Save/);
    expect(screen.getByText('Enter a price above 0, like 250 or 99.50.')).toBeTruthy();
    expect(sent).toHaveLength(0);
    typeIn('Dahi Kebab', '');
    fireEvent.blur(box('Dahi Kebab'));
    expect(box('Dahi Kebab').value).toBe('289');
    expect(button('No price changed yet')).toBeTruthy();
  });

  it('asks once more about a price that moves by more than half', async () => {
    open('dahi-kebab');
    typeIn('Dahi Kebab', '2890');
    press('Save 1 price');
    const ask = within(screen.getByRole('dialog', { name: 'Are these right?' }));
    expect(ask.getByText(/2,890/)).toBeTruthy();
    fireEvent.click(ask.getByRole('button', { name: 'Check again' }));
    expect(sent).toHaveLength(0);
    press('Save 1 price');
    press('Save anyway');
    await screen.findByText('1 price changed');
  });

  it("names what a colleague changed, keeps what was typed, and saves against today's prices", async () => {
    open('paneer-tikka', 'dahi-kebab', 'dal-makhani');
    press('+5%');
    typeIn('Dahi Kebab', '310');
    answer = refuse({
      error: 'prices_changed',
      prices: [
        { dish: 'paneer-tikka', size: 'full', price: 600 },
        { dish: 'dahi-kebab', price: 299 },
        { dish: 'dal-makhani', price: null },
      ],
    });
    press('Save 4 prices');
    const said = within(await screen.findByRole('alert'));
    expect(said.getByText(/Paneer Tikka, Full · 10 pcs is .600 now/)).toBeTruthy();
    expect(said.getByText(/Dal Makhani is no longer on the menu/)).toBeTruthy();
    expect(screen.queryByLabelText('New price of Dal Makhani')).toBeNull();
    expect(box('Dahi Kebab').value).toBe('310');
    expect(box(TIKKA[1]!).value).toBe('630');
    answer = () => Promise.resolve({});
    press('Save 3 prices');
    await screen.findByText('3 prices changed');
    expect(sent[1]).toContainEqual({ dish: 'dahi-kebab', was: 299, price: 310 });
  });

  it('asks before closing with unsaved prices, and not without', () => {
    open('dahi-kebab');
    press('Close');
    expect(onClose).toHaveBeenCalledTimes(1);
    press('+5%');
    press('Close');
    expect(onClose).toHaveBeenCalledTimes(1);
    press('Go back');
    expect(box('Dahi Kebab').value).toBe('303');
    press('Close');
    press('Close without saving');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps the window as it is when no answer came, to press again', async () => {
    open('dahi-kebab');
    press('+5%');
    answer = () => Promise.reject(new ApiError(0, 'x'));
    press('Save 1 price');
    await screen.findByRole('status');
    answer = () => Promise.resolve({});
    press('Save 1 price');
    await screen.findByText('1 price changed');
    expect(sent[1]).toEqual(sent[0]);
  });
});

describe('the dish editor', () => {
  it('shows a price changed meanwhile, keeps the other edits, and saves with it', async () => {
    const [tikka] = some('paneer-tikka');
    show(<DishEditor menu={menu} dish={tikka} category={tikka!.categoryId} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/^Dish name|^Name/), {
      target: { value: 'Paneer Tikka Special' },
    });
    answer = refuse({
      error: 'prices_changed',
      prices: [{ dish: 'paneer-tikka', size: 'full', price: 600 }],
    });
    press('Save dish');
    expect((await screen.findAllByText(/It is now Full · 10 pcs .600/)).length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('600')).toBeTruthy();
    answer = () => Promise.resolve({ slug: 'paneer-tikka', name: 'Paneer Tikka Special' });
    press('Save dish');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(dishes[0]!.pricesWere).toEqual([
      { size: 'half', price: 329 },
      { size: 'full', price: 549 },
    ]);
    expect(dishes[1]).toMatchObject({
      name: 'Paneer Tikka Special',
      pricesWere: [
        { size: 'half', price: 329 },
        { size: 'full', price: 600 },
      ],
    });
    expect(dishes[1]!.variants?.map((v) => v.price)).toEqual([329, 600]);
  });
});
