import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { KitchenBoard } from '@/components/kitchen/board/KitchenBoard';
import { ToastProvider } from '@/context/ToastContext';
import { DESKTOP_QUERY } from '@/hooks/useMediaQuery';
import type { AdminBranch } from '@/types/admin';
import type { Order, OrderStatus } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The kitchen board on a tablet (batch 1b): New and Cooking are one list, so a ticket keeps its
 * place after Start cooking; a double tap doesn't mark it ready too; from 1024px the three lanes
 * stand side by side as before.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['kitchen.view', 'kitchen.update'],
  features: [],
} as unknown as AdminBranch;

const order = (code: string, minutesAgo: number, status: OrderStatus): Order => {
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const items = [
    {
      dishSlug: 'dahi-kebab',
      name: 'Dahi Kebab',
      veg: true,
      quantity: 1,
      details: [],
      unitPrice: 1,
    },
  ];
  const timeline = [{ status: 'received' as const, time: '', at }];
  return {
    id: code,
    branchId: region.id,
    mode: 'dineIn',
    table: Number(code.slice(1)),
    customerName: 'Guest',
    placedBy: 'other',
    sessionId: 's1',
    placedAt: at,
    status,
    items,
    itemTotal: 0,
    total: 0,
    payment: { method: 'counter', status: 'unpaid' },
    timeline,
    rounds: [{ number: 1, placedAt: at, status, items, timeline, changeableUntil: at }],
  };
};
/**
 * Oldest first: one cooking, two new, one ready. Each test has its own (the taps' queue outlives
 * a test, as it outlives a page): B4 to B7, then C4 to C7…
 */
let orders: Order[] = [];
let run = 'A';
const id = (n: number) => `${run}${n}`;
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return { api: { ...api, branchOrders: () => Promise.resolve({ orders }) } };
});
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));

const screenIs = (wide: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === DESKTOP_QUERY && wide,
    addEventListener() {},
    removeEventListener() {},
  }));
const show = async () => {
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <KitchenBoard />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
  await screen.findAllByRole('article');
};
/** The tickets on the screen, top to bottom: the table, and what its big button says. */
const tickets = () =>
  screen
    .getAllByRole('article')
    .map((a) => [
      Number(a.getAttribute('data-ticket')?.slice(1, 2)),
      within(a).queryByText(/^(Start cooking|Mark ready)$/)?.textContent ?? 'none',
    ]);
const start = (n: number) => screen.getByRole('button', { name: `Start cooking order ${id(n)}` });
const ready = (n: number) => screen.getByRole('button', { name: `Mark order ${id(n)} ready` });
const wait = (ms: number) => act(() => vi.setSystemTime(Date.now() + ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  run = String.fromCharCode(run.charCodeAt(0) + 1);
  orders = [
    order(id(4), 12, 'preparing'),
    order(id(5), 8, 'received'),
    order(id(6), 3, 'received'),
    order(id(7), 20, 'ready'),
  ];
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('on a tablet', () => {
  it('keeps a ticket in its place after Start cooking', async () => {
    screenIs(false);
    await show();
    expect(tickets()).toEqual([
      [4, 'Mark ready'],
      [5, 'Start cooking'],
      [6, 'Start cooking'],
    ]);
    const tab = screen.getByRole('button', { name: /^New & cooking/ });
    expect(tab).toHaveTextContent('New & cooking32 new');
    fireEvent.click(start(5));
    expect(tickets()).toEqual([
      [4, 'Mark ready'],
      [5, 'Mark ready'],
      [6, 'Start cooking'],
    ]);
    expect(tab).toHaveTextContent('New & cooking31 new');
    // Which is which is said on each.
    const [, started, fresh] = screen.getAllByRole('article');
    expect(within(started!).getByText('Cooking')).toBeInTheDocument();
    expect(within(fresh!).getByText('New')).toBeInTheDocument();
  });

  it('takes a double tap as one, so food isn’t called ready before it’s cooked', async () => {
    screenIs(false);
    await show();
    fireEvent.click(start(6));
    wait(300);
    fireEvent.click(ready(6));
    expect(tickets()).toContainEqual([6, 'Mark ready']);
    wait(800);
    fireEvent.click(ready(6));
    expect(tickets().map(([table]) => table)).toEqual([4, 5]);
  });

  it('has the ready ones on their own tab', async () => {
    screenIs(false);
    await show();
    fireEvent.click(screen.getByRole('button', { name: /^Ready/, pressed: false }));
    expect(tickets()).toEqual([[7, 'none']]);
  });
});

it('from 1024px keeps the three lanes side by side', async () => {
  screenIs(true);
  await show();
  const lanes = ['New', 'Cooking', 'Ready'].map((name) => screen.getByRole('region', { name }));
  expect(lanes.map((lane) => within(lane).getAllByRole('article').length)).toEqual([2, 1, 1]);
  expect(screen.queryByRole('button', { name: /^New & cooking/ })).not.toBeInTheDocument();
});
