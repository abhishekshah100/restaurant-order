import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OrderPad } from '@/components/admin/orderPad/OrderPad';
import { ReservationEditor } from '@/components/admin/reservations/ReservationEditor';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { bookingDetailsFrom, orderDetailsFrom, takeBack } from '@/lib/knownGuest';
import { isAvailable, type MenuCatalog } from '@/lib/menu';
import { emptyPhoneDraft, hasChoices, type PhoneMode } from '@/lib/orderPad';
import type { ReservationForm } from '@/lib/reservations';
import type { AdminBranch, KnownGuest } from '@/types/admin';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * A repeat guest by their number (step 2d, API ADR-119): nothing is filled in without a tap,
 * nothing typed is replaced, and another number takes back what the first one's brought in.
 */

const PHONE = '9811122233';
const base = testBranch();
const region = {
  ...base,
  modes: {
    ...base.modes,
    delivery: {
      ...base.modes.delivery,
      enabled: true,
      zones: [
        {
          id: 'near',
          name: 'Near',
          areas: ['Domlur', 'Ulsoor'],
          fee: 40,
          minimumOrder: 0,
          etaMinutes: 30,
        },
      ],
    },
  },
} as unknown as typeof base;
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.take', 'reservations.manage'],
  features: [],
} as unknown as AdminBranch;

const menus: { current?: MenuCatalog } = {};
const dish = () =>
  (menus.current ??= testMenu()).categories
    .flatMap((c) => menus.current?.dishesIn(c.id) ?? [])
    .find((d) => !d.variants?.length && !hasChoices(d) && isAvailable(d));

let guest: KnownGuest;
const asked: (string | null)[] = [];
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useKnownGuestRead: (_branch: string, phone: string | null) => {
    asked.push(phone);
    return {
      data:
        phone === null
          ? undefined
          : phone === PHONE
            ? guest
            : { known: false, orders: 0, bookings: 0 },
    };
  },
}));
vi.mock('@/api/adminDashboard', async (original) => ({
  ...(await original<object>()),
  useBranchMenu: () => ({ sellable: (menus.current ??= testMenu()) }),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => {} }),
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  asked.length = 0;
  guest = {
    known: true,
    name: 'Sita Sharma',
    orders: 4,
    bookings: 1,
    lastAt: '2026-12-12T10:00:00Z',
    partySize: 6,
    address: { line: '12 Lake Road', area: 'Domlur', label: 'home' },
    lastOrder: {
      placedAt: '2026-12-12T10:00:00Z',
      items: [
        { dishSlug: dish()?.slug ?? '', name: dish()?.name ?? '', quantity: 2 },
        { dishSlug: 'gone', name: 'Old Special', quantity: 1 },
      ],
    },
  };
});

const show = (ui: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {ui}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
const pad = (mode: PhoneMode) =>
  show(<OrderPad target={{ kind: 'phone', mode }} onClose={() => {}} />);
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const value = (label: RegExp | string) => screen.getByLabelText<HTMLInputElement>(label).value;

describe('a phone order', () => {
  it('knows a repeat guest once the number is complete, and fills in only on a tap', () => {
    pad('delivery');
    type('Mobile number', PHONE.slice(0, 9));
    expect(screen.queryByText('Sita Sharma')).toBeNull();
    expect(asked.every((phone) => phone === null)).toBe(true);
    type('Mobile number', PHONE);
    expect(screen.getByRole('region', { name: 'Known guest' }).textContent).toMatch(
      /Sita Sharma · 4 orders · 1 booking · last on /,
    );
    expect(screen.getByText(/Don't read it out/)).toBeTruthy();

    tap(/Same as last order · 2 items/);
    expect(screen.getByText(/left out: Old Special/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Same as last order/ })).toBeNull();
    tap(/Review/);
    expect(value("Customer's name")).toBe('');
    tap('Use details');
    expect(value("Customer's name")).toBe('Sita Sharma');
    expect(value(/House|street/i)).toBe('12 Lake Road');
    expect(screen.queryByRole('button', { name: 'Use details' })).toBeNull();
  });

  it('takes back the first number’s details and dishes when the number was another', () => {
    pad('takeaway');
    type('Mobile number', PHONE);
    tap(/Same as last order/);
    tap('Use details');
    type('Mobile number', '9811122234');
    expect(screen.queryByText('Sita Sharma')).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Review/ }).disabled).toBe(true);
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it('says when the last address is outside today’s areas, and leaves it out', () => {
    guest = { ...guest, address: { line: '1 Far Road', area: 'Whitefield', label: 'home' } };
    pad('delivery');
    type('Mobile number', PHONE);
    expect(screen.getByText(/outside today's delivery areas/)).toBeTruthy();
    expect(screen.queryByText(/Don't read it out/)).toBeNull();
    expect(orderDetailsFrom(guest, emptyPhoneDraft(), 'delivery', ['Domlur'])).toEqual({
      name: 'Sita Sharma',
    });
  });
});

describe('a booking', () => {
  it('fills in the name and the usual party, and takes them back for another number', () => {
    show(<ReservationEditor target={{ kind: 'new' }} onClose={() => {}} />);
    type(/Mobile/, PHONE);
    tap('Use details');
    expect(value('Name')).toBe('Sita Sharma');
    expect(screen.getByRole('button', { name: '6 guests', pressed: true })).toBeTruthy();
    type(/Mobile/, '9811122234');
    expect(value('Name')).toBe('');
    expect(screen.getByRole('button', { name: '2 guests', pressed: true })).toBeTruthy();
  });

  it('keeps a party and a name staff gave', () => {
    show(<ReservationEditor target={{ kind: 'new' }} onClose={() => {}} />);
    tap('3 guests');
    type('Name', 'Ram');
    type(/Mobile/, PHONE);
    expect(screen.getByText('Sita Sharma')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use details' })).toBeNull();
    expect(
      bookingDetailsFrom(guest, { guestName: ' ', partySize: 3 } as ReservationForm, true),
    ).toEqual({ guestName: 'Sita Sharma' });
  });
});

describe('what may be filled in', () => {
  it('never replaces what was typed, nor an address in another area than the caller’s', () => {
    const draft = emptyPhoneDraft();
    const areas = ['Domlur', 'Ulsoor'];
    expect(orderDetailsFrom(guest, { ...draft, name: 'Ram' }, 'takeaway', areas)).toEqual({});
    const typed = { ...draft, name: 'Ram', address: { ...draft.address, line: '9 New Road' } };
    expect(orderDetailsFrom(guest, typed, 'delivery', areas)).toEqual({});
    const elsewhere = { ...draft, name: 'Ram', address: { ...draft.address, area: 'Ulsoor' } };
    expect(orderDetailsFrom(guest, elsewhere, 'delivery', areas)).toEqual({});
  });

  it('takes back only what is still as it was filled', () => {
    expect(
      takeBack({ name: 'Sita Rai', phone: '1' }, { name: 'Sita Sharma' }, { name: '', phone: '' }),
    ).toEqual({ name: 'Sita Rai', phone: '1' });
  });
});
