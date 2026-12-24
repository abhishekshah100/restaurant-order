import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import type { AddExpenseRequest, Expense } from '@/api/contracts';
import { api } from '@/api/endpoints';
import { useAddExpenses } from '@/api/mutations/expenses';
import { refreshAfter } from '@/api/refreshAfter';

/*
 * Several expenses saved in one go (last month's costs again): one after another, a refusal is that
 * one's own, no answer stops the rest, and a session that's over is left to the app.
 */

vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
vi.mock('@/api/refreshAfter', async (original) => ({
  ...(await original<object>()),
  refreshAfter: vi.fn(),
}));

const bodies: AddExpenseRequest[] = ['rent', 'water', 'power'].map((entryId) => ({
  entryId,
  categoryId: entryId,
  amount: 900,
  day: '2026-12-02',
  method: 'cash',
}));

/** Sends the three; `failed` is what the second meets. */
function send(failed: ApiError) {
  const post = vi.spyOn(api, 'addExpense').mockReset();
  post.mockImplementation((_token, _branchId, { entryId }) =>
    entryId === 'water' ? Promise.reject(failed) : Promise.resolve({ id: entryId } as Expense),
  );
  vi.mocked(refreshAfter).mockClear();
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useAddExpenses(), { wrapper });
  const done = act(() => result.current.mutateAsync({ branchId: 'ktm', bodies }));
  return { done, posted: () => post.mock.calls.map(([, , body]) => body.entryId) };
}
const failure = (status: number, error?: string) =>
  new ApiError(status, 'expenses', error ? ({ success: false, error } as never) : undefined);

it.each([
  ['the drawer is closed', failure(409, 'register_closed')],
  ['something in it is wrong', failure(400, 'invalid_request')],
])('goes on with the rest when one is refused: %s', async (_why, error) => {
  const { done, posted } = send(error);
  expect(await done).toEqual([
    { entryId: 'rent' },
    { entryId: 'water', error },
    { entryId: 'power' },
  ]);
  expect(posted()).toEqual(['rent', 'water', 'power']);
  // The lists are read again once, not after each.
  expect(refreshAfter).toHaveBeenCalledOnce();
  expect(refreshAfter).toHaveBeenCalledWith(expect.anything(), 'expensesChanged', 'ktm');
});

it.each([
  ['no answer', failure(0)],
  ['the server is in trouble', failure(500)],
])('stops at what the rest would meet too: %s', async (_why, error) => {
  const { done, posted } = send(error);
  // The one not sent isn't in the answer: it's still to add.
  expect(await done).toEqual([{ entryId: 'rent' }, { entryId: 'water', error }]);
  expect(posted()).toEqual(['rent', 'water']);
  expect(refreshAfter).toHaveBeenCalledOnce();
});

it('fails when the session is over, so the app asks to sign in again', async () => {
  const error = failure(401, 'unauthorized');
  const { done, posted } = send(error);
  await expect(done).rejects.toBe(error);
  expect(posted()).toEqual(['rent', 'water']);
  // What was saved before it shows.
  expect(refreshAfter).toHaveBeenCalledOnce();
});
