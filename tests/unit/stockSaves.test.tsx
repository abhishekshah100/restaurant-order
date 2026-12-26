import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useReceive, useWasteStock, useWriteOffBatches } from '@/api/mutations';
import { CountDialog } from '@/components/admin/inventory/CountDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { StockCount } from '@/types/inventory';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Stock saves don't wait for every list to load again (batch 1b): a window closes, and Next goes
 * on, as soon as the server has it. A row that stays on screen with its button still waits.
 */

/** Slow mobile data: the lists read again after a save are never in while the test looks. */
const refreshed = vi.fn<(change: string) => void>();
vi.mock('@/api/refreshAfter', async (original) => ({
  ...(await original<object>()),
  refreshAfter: (_client: unknown, change: string) => {
    refreshed(change);
    return new Promise(() => {});
  },
}));

const count = (counted: Partial<Record<string, number>>, over: Partial<StockCount> = {}) =>
  ({
    id: 'c1',
    number: 12,
    scope: 'all',
    status: 'counting',
    startedAt: '2026-12-25T10:00:00Z',
    counted: Object.keys(counted).length,
    total: 2,
    blind: false,
    lines: ['Onion', 'Tomato'].map((name) => ({
      ingredientId: name.toLowerCase(),
      name,
      categoryId: null,
      unit: 'kg',
      packs: [],
      ...(counted[name] === undefined ? {} : { counted: counted[name], difference: 0 }),
    })),
    ...over,
  }) as StockCount;
const saved = vi.fn<(lines: { ingredientId: string; counted: number | null }[]) => void>();
const stepped = vi.fn<(step: string) => void>();
/** What the count is on the server. */
let now: StockCount;
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return {
    api: {
      ...api,
      stockCount: () => Promise.resolve(now),
      ingredients: () => Promise.resolve({ ingredients: [], categories: [] }),
      saveCountLines: (
        _token: string,
        _branch: string,
        _id: string,
        lines: { ingredientId: string; counted: number }[],
      ) => {
        saved(lines);
        now = count({
          ...Object.fromEntries(
            now.lines.filter((l) => l.counted !== undefined).map((l) => [l.name, l.counted]),
          ),
          ...Object.fromEntries(
            lines.map((l) => [l.ingredientId === 'onion' ? 'Onion' : 'Tomato', l.counted]),
          ),
        });
        return Promise.resolve(now);
      },
      countStep: (_token: string, _branch: string, _id: string, step: string) => {
        stepped(step);
        return Promise.resolve({ ...now, status: 'applied' });
      },
      wasteStock: () => Promise.resolve({}),
      writeOffBatches: () => Promise.resolve({}),
      receive: () => Promise.resolve({ number: 3 }),
    },
  };
});
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
// jsdom has no ResizeObserver (the dialogs' scroll hints watch their size), nor media queries.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal('matchMedia', () => ({
  matches: true,
  addEventListener() {},
  removeEventListener() {},
}));

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['inventory.view', 'inventory.count', 'inventory.manage'],
  features: [],
} as unknown as AdminBranch;
const open = () =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <CountDialog id="c1" onClose={() => {}} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  now = count({});
  for (const mock of [refreshed, saved, stepped]) mock.mockClear();
});

describe('a stock count', () => {
  it('goes to the next item as soon as this one is saved', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Onion' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '4' } });
    fireEvent.click(button('Next'));
    expect(await screen.findByRole('heading', { name: 'Tomato' })).toBeInTheDocument();
    expect(saved).toHaveBeenCalledWith([{ ingredientId: 'onion', counted: 4 }]);
    // Only the counts are read again: the stock itself hasn't moved.
    expect(refreshed.mock.calls).toEqual([['countSaved']]);
    // Back to the onions: what the server has, not an empty box.
    fireEvent.click(button('Back'));
    expect(screen.getByRole('textbox')).toHaveValue('4');
  });

  it('can’t be applied twice: the answer is on screen at once', async () => {
    now = count({ Onion: 4, Tomato: 2 });
    open();
    fireEvent.click(await screen.findByRole('button', { name: /^Apply/ }));
    fireEvent.click(await screen.findByRole('button', { name: /^Tap again/ }));
    expect(await screen.findByText('Applied')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Apply|Tap again)/ })).not.toBeInTheDocument();
    expect(stepped.mock.calls).toEqual([['apply']]);
    expect(refreshed.mock.calls).toEqual([['stockChanged']]);
  });

  it('says which items need a reason, and opens their boxes', async () => {
    const { lines } = count({ Onion: 4, Tomato: 2 });
    now = count(
      { Onion: 4, Tomato: 2 },
      { lines: lines.map((l) => (l.name === 'Onion' ? { ...l, difference: -9, big: true } : l)) },
    );
    open();
    // One item at a time, as phones open it: no reason boxes here.
    fireEvent.click(await screen.findByRole('button', { name: /^Apply/ }));
    expect(await screen.findByText('Say why for Onion.')).toBeInTheDocument();
    const why = screen.getByLabelText('Why the difference');
    expect(why).toHaveAccessibleDescription('Say why: the difference is big.');
    // The tomatoes add up: only what needs a word is listed.
    expect(screen.queryByText('Tomato')).not.toBeInTheDocument();
    expect(stepped).not.toHaveBeenCalled();

    fireEvent.change(why, { target: { value: 'Spoiled' } });
    fireEvent.click(button(/^Apply/));
    fireEvent.click(await screen.findByRole('button', { name: /^Tap again/ }));
    expect(await screen.findByText('Applied')).toBeInTheDocument();
    expect(stepped.mock.calls).toEqual([['apply']]);
  });
});

describe('when a save is done', () => {
  /** Whether it's done while the lists are still loading. */
  const done = async (useSave: () => { mutateAsync: (v: never) => Promise<unknown> }) => {
    const { result } = renderHook(useSave, { wrapper: ApiTestProvider });
    let finished = false;
    await act(async () => {
      void result.current.mutateAsync({ branchId: region.id } as never).then(() => {
        finished = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    return finished;
  };

  it('is when the server has it, for a window that closes', async () => {
    expect(await done(useWasteStock as never)).toBe(true);
    expect(await done(useReceive as never)).toBe(true);
    expect(refreshed.mock.calls).toEqual([['stockChanged'], ['purchasingChanged']]);
  });

  it('is when the list is up to date, for a row that stays with its button', async () => {
    expect(await done(useWriteOffBatches as never)).toBe(false);
  });
});
