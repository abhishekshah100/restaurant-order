import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { RotaRequests } from '@/components/admin/team/RotaRequests';
import { copyOutcome } from '@/lib/rota';
import type { AdminBranch, TimeOffView } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/* Team › Requests: approving leave takes the person off the rota; what Copy last week says. */

const mutate = vi.fn();
const showToast = vi.fn();
let requests: TimeOffView[] = [];
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<typeof import('@/api/hooks')>()),
  useRotaRequests: () => ({ data: { timeOff: requests, swaps: [], waiting: requests.length } }),
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<typeof import('@/api/mutations')>()),
  useTimeOff: () => ({ mutate, isPending: false }),
  useShiftSwap: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@/context/ToastContext', () => ({ useToast: () => ({ showToast }) }));

const leave = (planned?: TimeOffView['planned']): TimeOffView => ({
  id: 'r1',
  staff: { id: 's1', name: 'Asha' },
  from: '2026-12-30',
  to: '2027-01-02',
  reason: 'Wedding',
  status: 'pending',
  createdAt: '2026-12-28T08:00:00Z',
  ...(planned ? { planned } : {}),
});
const open = async (planned?: TimeOffView['planned']) => {
  requests = [leave(planned)];
  const region = testBranch('ktm-thamel');
  const branch = { id: region.id, name: region.name, permissions: ['rota.plan'] };
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider
        branch={branch as unknown as AdminBranch}
        region={region}
        canSwitch={false}
      >
        <RotaRequests />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
  return screen.findByRole('button', { name: 'Approve' });
};
const sent = () => mutate.mock.calls[0]?.[0].decide;

beforeEach(() => {
  mutate.mockReset();
  showToast.mockReset();
});

describe('leave on days someone is planned', () => {
  it('offers to take them off the rota, ticked, and says what goes', async () => {
    const approve = await open({ shifts: 3, swaps: 1 });
    const tick = screen.getByRole('checkbox', { name: /take them off those days \(3 shifts\)/ });
    expect(tick.getAttribute('aria-checked')).toBe('true');
    expect(tick.textContent).toContain('1 swap request for these shifts goes too.');
    fireEvent.click(approve);
    expect(sent()).toMatchObject({ approve: true, removeShifts: true });
    act(() => mutate.mock.calls[0]?.[1].onSuccess({ removedShifts: 3 }));
    expect(showToast.mock.calls[0]?.[0]).toBe('Approved, and 3 shifts taken off the rota.');
  });

  it('leaves the rota alone with the tick off, or when declined', async () => {
    const approve = await open({ shifts: 1, swaps: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(sent()).not.toHaveProperty('removeShifts');
    mutate.mockReset();
    fireEvent.click(screen.getByRole('checkbox', { name: /that day \(1 shift\)/ }));
    fireEvent.click(approve);
    expect(sent()).toMatchObject({ approve: true });
    expect(sent()).not.toHaveProperty('removeShifts');
  });

  it('has no tick with nothing planned, or from an older server', async () => {
    await open({ shifts: 0, swaps: 0 });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('says when someone else answered first', async () => {
    fireEvent.click(await open());
    expect(screen.queryByRole('checkbox')).toBeNull();
    act(() => mutate.mock.calls[0]?.[1].onError(new ApiError(409, 'x', { error: 'conflict' })));
    expect(showToast.mock.calls[0]?.[0]).toBe('This request was already answered or cancelled.');
  });
});

describe('what Copy last week did', () => {
  it('names shifts left out for leave; goes by the shifts on an older server', () => {
    const week = (shifts: number, more = {}) => ({ shifts: Array(shifts).fill(0), ...more });
    expect(copyOutcome(1, week(3, { copied: 2, onLeave: 0 }))).toBe('copied');
    expect(copyOutcome(1, week(3, { copied: 2, onLeave: 2 }))).toBe('copiedOnLeave');
    expect(copyOutcome(1, week(1, { copied: 0, onLeave: 2 }))).toBe('allOnLeave');
    expect(copyOutcome(1, week(1, { copied: 0, onLeave: 0 }))).toBe('nothingToCopy');
    expect([copyOutcome(1, week(3)), copyOutcome(1, week(1))]).toEqual(['copied', 'nothingToCopy']);
  });
});
