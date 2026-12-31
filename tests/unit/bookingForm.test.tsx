import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { ArrivingSoon } from '@/components/admin/home/ArrivingSoon';
import { DepositDialog } from '@/components/admin/reservations/DepositDialog';
import {
  ReservationEditor,
  type EditorTarget,
} from '@/components/admin/reservations/ReservationEditor';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch, AdminFloor, Reservation, ReservationRules } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The booking form in fewer taps (batch 1b): the time and the party size are buttons, the best
 * table is chosen by itself until staff tap their own, a table booked at the time picked since
 * is said and never sent, and a guest who didn't come before has the deposit ready. A party
 * marked a no-show stays under Arriving soon while it can still be seated.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['reservations.view', 'reservations.manage'],
  features: [],
} as unknown as AdminBranch;

const NOW = new Date('2026-10-15T10:30:00Z'); // 4:00 PM in Bengaluru
const at = (time: string, day = '2026-10-15') => `${day}T${time}:00+05:30`;
const booking = (fields: Partial<Reservation> = {}): Reservation => ({
  id: 'R1001',
  table: 1,
  guestName: 'Meera Iyer',
  phone: '9876543210',
  partySize: 2,
  at: at('20:00'),
  minutes: 90,
  status: 'booked',
  createdAt: '2026-10-14T09:00:00.000Z',
  createdBy: 'Arjun Mehta',
  ...fields,
});
const rules = {
  noShowAfterMinutes: 30,
  depositPartySize: 0,
  depositAfterNoShows: 1,
  depositPerPerson: 200,
  cancelHours: 4,
} as unknown as ReservationRules;
const floors = [
  {
    id: 'ground',
    name: 'Ground floor',
    tables: [
      { table: 1, seats: 2, status: 'available' },
      { table: 2, seats: 4, status: 'available' },
      { table: 3, seats: 4, status: 'available' },
      { table: 4, seats: 6, status: 'available' },
    ],
  },
] as unknown as AdminFloor[];

let reservations: Reservation[];
let read: boolean;
let noShows: number;
const saved: { id?: string; body: { tables: number[]; at: string; partySize: number } }[] = [];
let refusal: ApiError | null;
const toasts: string[] = [];

vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useFloorPlan: () => ({ data: read ? { floors } : undefined }),
  useReservations: () => ({ data: { reservations, rules, generatedAt: NOW.toISOString() } }),
  useGuestHistory: (_branch: string, phone: string | null) => ({
    data: phone ? { noShows } : undefined,
  }),
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useSaveReservation: () => ({
    isPending: false,
    mutateAsync: (variables: (typeof saved)[number]) => {
      saved.push(variables);
      return refusal ? Promise.reject(refusal) : Promise.resolve(booking(variables.body));
    },
  }),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: (message: string) => toasts.push(message) }),
}));
// jsdom has no ResizeObserver (the dialog's scroll hints watch its size).
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const show = (ui: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {ui}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
const onClose = vi.fn();
const open = (target: EditorTarget = { kind: 'new' }) =>
  show(<ReservationEditor target={target} onClose={onClose} />);
const tap = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', typeof name === 'string' ? { name } : { name }));
const pressed = (group: string) =>
  within(screen.getByRole('group', { name: group }))
    .queryAllByRole('button', { pressed: true })
    .map((b) => b.getAttribute('aria-label') ?? b.textContent);
const guest = () => {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rahul Mehta' } });
  fireEvent.change(screen.getByLabelText(/Mobile/), { target: { value: '9876501234' } });
};
const book = () => tap('Book table');

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  reservations = [];
  read = true;
  noShows = 0;
  refusal = null;
  saved.length = 0;
  toasts.length = 0;
  onClose.mockClear();
});
afterEach(() => vi.useRealTimers());

describe('the booking form', () => {
  it('takes the time and the party in a tap each, and chooses the best table', async () => {
    open();
    guest();
    expect(pressed('Party size')).toEqual(['2 guests']);
    tap('4 guests');
    expect(screen.getByText(/Pick a time first/)).toBeTruthy();
    tap('7 PM');
    expect(pressed('Time')).toEqual(['7 PM']);
    expect(pressed('Exact time')).toEqual(['7:00 PM']);
    tap('7:30 PM');
    expect(pressed('Time')).toEqual(['7 PM']);
    expect(pressed('Exact time')).toEqual(['7:30 PM']);
    expect(pressed('Tables')).toEqual(['Table 2, 4 seats, Best fit']);
    expect(screen.getByText(/The best fit is chosen for you/)).toBeTruthy();
    book();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(saved).toHaveLength(1);
    expect(saved[0]!.body).toMatchObject({ at: at('19:30'), partySize: 4, tables: [2] });
    expect(toasts[0]).toMatch(/^Table 2 booked for/);
  });

  it('moves the table chosen along with the time, the length and the party', () => {
    // Table 1 has guests from 8:00 to 9:30.
    reservations = [booking()];
    open();
    // Its last hour has one time (it closes at 9): the hour alone picks it.
    tap('8 PM');
    expect(screen.queryByRole('group', { name: 'Exact time' })).toBeNull();
    expect(pressed('Tables')).toEqual(['Table 2, 4 seats, Best fit']);
    tap('6 PM');
    expect(pressed('Tables')).toEqual(['Table 1, 2 seats, Best fit']);
    // 6:45 for an hour and a half runs into them; for an hour it doesn't.
    tap('6:45 PM');
    expect(pressed('Tables')).toEqual(['Table 2, 4 seats, Best fit']);
    tap('1 h');
    expect(pressed('Tables')).toEqual(['Table 1, 2 seats, Best fit']);
    tap('8 guests');
    expect(pressed('Tables')).toEqual(['Table 2, 4 seats, Best fit', 'Table 3, 4 seats, Best fit']);
    // A big party: 9+, then its size.
    tap('9 guests or more');
    expect(pressed('Party size')).toEqual(['9 guests']);
    tap('16 guests');
    expect(pressed('Tables')).toHaveLength(4);
  });

  it('lets staff tap their own, keeps it, and gives the best fit back', () => {
    open();
    tap('8 PM');
    expect(pressed('Tables')).toEqual(['Table 1, 2 seats, Best fit']);
    // The first tap replaces the table chosen; more add to it.
    tap(/^Table 3,/);
    expect(pressed('Tables')).toEqual(['Table 3, 4 seats']);
    tap(/^Table 4,/);
    expect(pressed('Tables')).toEqual(['Table 3, 4 seats', 'Table 4, 6 seats']);
    tap('5 guests');
    tap('7 PM');
    expect(pressed('Tables')).toEqual(['Table 3, 4 seats', 'Table 4, 6 seats, Best fit']);
    tap('Use Table 4');
    expect(pressed('Tables')).toEqual(['Table 4, 6 seats, Best fit']);
    tap('2 guests');
    expect(pressed('Tables')).toEqual(['Table 1, 2 seats, Best fit']);
  });

  it('keeps the table chosen when it is tapped, as staff who always tapped it will', () => {
    open();
    tap('8 PM');
    tap(/^Table 1,/);
    expect(pressed('Tables')).toEqual(['Table 1, 2 seats, Best fit']);
  });

  it('opens on the day looked at, and keeps the time when the day changes', () => {
    open({ kind: 'new', day: '2026-10-24' });
    expect(pressed('Day')).toEqual(['Sat 24 Oct']);
    tap('7 PM');
    tap('7:30 PM');
    tap(/^Tomorrow/);
    expect(pressed('Day')).toEqual(['Tomorrow 16 Oct']);
    expect(pressed('Exact time')).toEqual(['7:30 PM']);
  });

  it('keeps a table’s own booking on it, and never sends one booked then', async () => {
    reservations = [booking({ table: 4, partySize: 6 })];
    open({ kind: 'new', table: 4 });
    guest();
    tap('6 PM');
    expect(pressed('Tables')).toEqual(['Table 4, 6 seats']);
    tap('8 PM');
    const said = /^Table 4 is booked for Meera Iyer on 15 Oct 2026, 8:00 PM/;
    expect(screen.getByText(said)).toBeTruthy();
    book();
    expect(saved).toHaveLength(0);
    expect(toasts.at(-1)).toMatch(said);
    // The next tap takes its place, though it can't be tapped off itself.
    tap(/^Table 3,/);
    expect(pressed('Tables')).toEqual(['Table 3, 4 seats']);
    expect(screen.queryByText(said)).toBeNull();
    book();
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.body.tables).toEqual([3]);
  });

  it('says when no free table fits, and while the tables are still being read', () => {
    reservations = [1, 2, 3, 4].map((table) => booking({ id: `R${table}`, table }));
    const { unmount } = open();
    tap('8 PM');
    expect(screen.getByText(/^No free table fits this party then/)).toBeTruthy();
    unmount();
    read = false;
    open();
    tap('8 PM');
    expect(screen.queryByText(/^No free table fits/)).toBeNull();
    expect(screen.getByText('Checking which tables are free…')).toBeTruthy();
  });

  it('asks staff to check again when someone else just booked the table chosen', async () => {
    refusal = new ApiError(409, 'x', { error: 'table_taken' } as never);
    open();
    guest();
    tap('8 PM');
    book();
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0]).toBe(
      'Someone else just booked that table. Check the table now, then book again.',
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('a guest who didn’t come before', () => {
  it('has the deposit the rules ask offered in a tap while booking', () => {
    noShows = 1;
    open();
    expect(screen.queryByRole('button', { name: /^Use ₹/ })).toBeNull();
    guest();
    expect(screen.getByText('1 no-show in the last 6 months')).toBeTruthy();
    // Never filled in here: an empty box is a booking without an advance.
    expect(screen.getByLabelText('Amount')).toHaveProperty('value', '');
    tap('Use ₹400');
    expect(screen.getByLabelText('Amount')).toHaveProperty('value', '400');
  });

  it('has it filled in when recording a deposit, until staff type another', () => {
    noShows = 2;
    show(<DepositDialog reservation={booking({ partySize: 3 })} rules={rules} onClose={onClose} />);
    const amount = screen.getByLabelText('Amount');
    expect(amount).toHaveProperty('value', '600');
    fireEvent.change(amount, { target: { value: '' } });
    expect(amount).toHaveProperty('value', '');
    fireEvent.change(amount, { target: { value: '250' } });
    expect(screen.getByRole('button', { name: 'Record ₹250' })).toBeTruthy();
  });

  it('leaves it empty for a guest who always came', () => {
    show(<DepositDialog reservation={booking()} rules={rules} onClose={onClose} />);
    expect(screen.getByLabelText('Amount')).toHaveProperty('value', '');
  });
});

describe('arriving soon', () => {
  const late = new Date(Date.parse(at('20:00')) + 40 * 60_000);

  it('keeps a party marked a no-show, with Seat, while it may still turn up', () => {
    reservations = [booking({ status: 'noShow' }), booking({ id: 'R2', guestName: 'Dev Patel' })];
    show(<ArrivingSoon now={late} />);
    expect(screen.getByText('No-show · 40 min late')).toBeTruthy();
    expect(screen.getByText('Late by 40 min')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Seat Meera Iyer at table 1' })).toBeTruthy();
  });

  it('lets go of it once its booked time is over', () => {
    reservations = [booking({ status: 'noShow', minutes: 30 })];
    const { container } = show(<ArrivingSoon now={late} />);
    expect(container.textContent).toBe('');
  });
});
