import { useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { StaffSearchResponse } from '@/api/contracts';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { SearchWindow } from '@/components/admin/shell/SearchWindow';
import { StaffSearch } from '@/components/admin/shell/StaffSearch';
import { ToastProvider } from '@/context/ToastContext';
import { useAskedParam } from '@/hooks/useAskedParam';
import type { AdminBranch, StaffPermission } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The staff search box (API ADR-131): each person finds only what their pages show, the server is
 * asked once per pause, and a search that couldn't be made is never "nothing found".
 */

const staffSearch = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin/dashboard/',
}));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
vi.mock('@/api/endpoints', async (original) => {
  const real = await original<typeof import('@/api/endpoints')>();
  return { ...real, api: { ...real.api, staffSearch } };
});
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useFeatures: () => ({ data: undefined }),
  useFloorPlan: (id: string | undefined) => ({
    data: id && { floors: [{ id: 'g', name: 'Ground', tables: [{ table: 12, seats: 4 }] }] },
  }),
}));

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const nothing: StaffSearchResponse = {
  orders: [],
  moreOrders: false,
  bookings: [],
  moreBookings: false,
};
const found: StaffSearchResponse = {
  orders: [
    {
      id: 'BLR-031',
      mode: 'takeaway',
      customerName: 'Sita Rai',
      status: 'served',
      paymentStatus: 'unpaid',
      total: 525,
      placedAt: '2026-12-12T08:00:00.000Z',
      invoice: 'BLR/26-27/000031',
    },
  ],
  moreOrders: true,
  bookings: [
    {
      id: 'R1004',
      guestName: 'Sita Lama',
      partySize: 4,
      tables: [4, 5],
      at: '2099-01-02T13:00:00.000Z',
      status: 'booked',
    },
  ],
  moreBookings: false,
};
beforeEach(() => {
  staffSearch.mockReset().mockResolvedValue(nothing);
  window.history.replaceState(null, '', '/admin/dashboard/');
});

const region = testBranch();
const WAITER: StaffPermission[] = [
  'orders.view',
  'orders.take',
  'payments.collect',
  'reservations.manage',
  'menu.availability.update',
];
const inShell = (permissions: StaffPermission[], page: React.ReactNode) => (
  <ApiTestProvider>
    <ToastProvider>
      <AdminWorkspaceProvider
        branch={
          {
            id: region.id,
            name: region.name,
            shortName: region.shortName,
            permissions,
          } as unknown as AdminBranch
        }
        region={region}
        canSwitch={false}
      >
        {page}
      </AdminWorkspaceProvider>
    </ToastProvider>
  </ApiTestProvider>
);
const open = async (permissions = WAITER) => {
  const onClose = vi.fn();
  const onOrder = vi.fn();
  render(inShell(permissions, <SearchWindow onClose={onClose} onOrder={onOrder} />));
  const field = await screen.findByRole('searchbox');
  const type = (value: string) => fireEvent.change(field, { target: { value } });
  return { onClose, onOrder, field, type };
};
const group = (name: string) => screen.queryByRole('region', { name });

describe('the search window', () => {
  it('is ready to type, and says what can be typed, by what the person may open', async () => {
    const { field } = await open();
    expect(field).toHaveFocus();
    expect(screen.getByText(/a table number, an order or invoice number, .* a dish/)).toBeVisible();
  });

  it('finds orders and bookings, says how they stand, and opens each', async () => {
    staffSearch.mockResolvedValue(found);
    const { type, onOrder, onClose } = await open();
    type('Sita');
    const order = await screen.findByRole('button', { name: /BLR-031 · Sita Rai/ });
    expect(order).toHaveTextContent('Takeaway');
    expect(order).toHaveTextContent('Unpaid');
    expect(order).toHaveTextContent('Invoice BLR/26-27/000031');
    const booking = screen.getByRole('link', { name: /R1004 · Sita Lama/ });
    expect(booking).toHaveTextContent('Tables 4 + 5');
    expect(booking.getAttribute('href')).toMatch(/reservations\/?\?day=2099-01-0\d&booking=R1004$/);
    expect(screen.getByRole('link', { name: /Open Order history/ })).toBeVisible();
    fireEvent.click(order);
    expect(onOrder).toHaveBeenCalledWith('BLR-031');
    fireEvent.click(booking);
    expect(onClose).toHaveBeenCalled();
  });

  it('asks the server once, after a pause, and never for one character', async () => {
    const { type } = await open();
    for (const typed of ['S', 'Si', 'Sit', 'Sita']) type(typed);
    await waitFor(() => expect(staffSearch).toHaveBeenCalled());
    expect(staffSearch.mock.calls.map((c) => c[2])).toEqual(['Sita']);
    expect(await screen.findByText('Nothing found for “Sita”.')).toBeVisible();
    type('1');
    expect(await screen.findByRole('link', { name: /Table 12/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/tables\/view\/?\?table=12$/),
    );
    await act(() => new Promise((done) => setTimeout(done, 400)));
    expect(staffSearch).toHaveBeenCalledTimes(1);
  });

  it('waits while someone is still typing', async () => {
    const { type } = await open();
    vi.useFakeTimers();
    try {
      for (const typed of ['Si', 'Sit', 'Sita']) {
        type(typed);
        act(() => void vi.advanceTimersByTime(250));
      }
      expect(staffSearch).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(50));
      expect(staffSearch.mock.calls.map((c) => c[2])).toEqual(['Sita']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never shows the last answers for something else typed since', async () => {
    staffSearch.mockResolvedValueOnce(found).mockReturnValueOnce(new Promise(() => {}));
    const { type } = await open();
    type('Sita');
    await screen.findByRole('button', { name: /BLR-031/ });
    type('Hari');
    expect(screen.queryByRole('button', { name: /BLR-031/ })).toBeNull();
    expect(screen.getByText('Searching…')).toBeVisible();
  });

  it("says it couldn't search, never that nothing was found; Try again asks again", async () => {
    staffSearch.mockRejectedValueOnce(new ApiError(400, 'x'));
    const { type } = await open();
    type('hours 12');
    expect(await screen.findByRole('alert')).toHaveTextContent("couldn't be searched");
    expect(screen.queryByText(/Nothing found/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Nothing found/)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('gives each person only their own pages, and asks only for them', async () => {
    const kitchen = await open(['kitchen.update', 'inventory.view']);
    kitchen.type('12');
    expect(group('Tables')).toBeNull();
    kitchen.type('order');
    await act(() => new Promise((done) => setTimeout(done, 400)));
    expect(staffSearch).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Orders' })).toBeNull();
    kitchen.type('stock');
    expect(group('Pages')).not.toBeNull();
  });

  it('finds settings only for who may open them', async () => {
    const waiter = await open();
    waiter.type('opening hours');
    expect(await screen.findByText(/Nothing found/)).toBeVisible();
  });

  it('finds a setting for a manager by what staff call it, and says where it is', async () => {
    const manager = await open([...WAITER, 'branch.settings.manage']);
    manager.type('hours');
    expect(await screen.findByRole('link', { name: /^Opening hours/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/settings\/hours\/?$/),
    );
    manager.type('wifi');
    const wifi = screen.getByRole('link', { name: /^Guest Wi-Fi/ });
    expect(wifi).toHaveTextContent('Settings › Restaurant info');
    expect(wifi).toHaveAttribute(
      'href',
      expect.stringMatching(/settings\/help-page\/?\?at=help-wifi-name$/),
    );
    // Kept on the page it's about.
    manager.type('no-show');
    expect(screen.getByRole('link', { name: /^Booking rules/ })).toHaveTextContent('Reservations');
  });

  it('finds dishes for who has the Menu page', async () => {
    const dish = (await import('../apiState')).testMenu().dishes[0]!.name;
    const waiter = await open();
    waiter.type(dish);
    await waitFor(() => expect(group('Dishes')).not.toBeNull());
  });

  it('leaves dishes out for a cashier', async () => {
    const dish = (await import('../apiState')).testMenu().dishes[0]!.name;
    const cashier = await open(['orders.view', 'payments.collect']);
    cashier.type(dish);
    expect(await screen.findByText(/Nothing found/)).toBeVisible();
    expect(group('Dishes')).toBeNull();
  });

  it('moves with the arrow keys, and Enter opens the first', async () => {
    staffSearch.mockResolvedValue(found);
    const { type, field, onOrder } = await open();
    type('Sita');
    const order = await screen.findByRole('button', { name: /BLR-031/ });
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(order).toHaveFocus();
    fireEvent.keyDown(order, { key: 'ArrowUp' });
    expect(field).toHaveFocus();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onOrder).toHaveBeenCalledWith('BLR-031');
  });
});

describe('Ctrl+K', () => {
  const press = (over: KeyboardEventInit) =>
    fireEvent.keyDown(document.body, { key: 'k', ...over });
  const show = async (page?: React.ReactNode) => {
    const onOpen = vi.fn();
    render(
      inShell(
        WAITER,
        <>
          <p>ready</p>
          {page}
          <StaffSearch open={false} onOpen={onOpen} onClose={vi.fn()} />
        </>,
      ),
    );
    await screen.findByText('ready');
    return onOpen;
  };

  it('opens the search, on a Mac with Cmd+K', async () => {
    const onOpen = await show();
    press({});
    press({ shiftKey: true, ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
    press({ ctrlKey: true });
    press({ metaKey: true });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('leaves an open dialog in front', async () => {
    const onOpen = await show(<div role="dialog" aria-label="Collect" />);
    press({ ctrlKey: true });
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('opened once by the address', () => {
  function Page() {
    const [asked, setAsked] = useState<string[]>([]);
    useAskedParam('booking', (id) => setAsked((all) => [...all, id]));
    return <p>asked {asked.join(',')}</p>;
  }

  it('opens it, takes it out of the address, and opens the same one again when asked again', async () => {
    window.history.replaceState(
      null,
      '',
      '/admin/dashboard/reservations/?day=2027-01-05&booking=R1',
    );
    render(<Page />);
    expect(await screen.findByText('asked R1')).toBeVisible();
    await waitFor(() => expect(window.location.search).toBe('?day=2027-01-05'));
    act(() => window.history.pushState(null, '', '?day=2027-01-05&booking=R1'));
    expect(await screen.findByText('asked R1,R1')).toBeVisible();
    await waitFor(() => expect(window.location.search).toBe('?day=2027-01-05'));
  });
});
