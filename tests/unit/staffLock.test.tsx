import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { ApiErrorBody } from '@/api/contracts';
import { makeQueryClient } from '@/api/queryClient';
import { lockStaff, sendPendingLocks, unlockStaff } from '@/api/staffLock';
import { LockScreen } from '@/components/admin/LockScreen';
import { IdleSignOut } from '@/components/admin/shell/IdleSignOut';
import {
  adminPinSet,
  adminSession,
  extendAdminSession,
  lockedStaff,
  selectAdminBranch,
  selectedAdminBranchId,
  signInAdmin,
} from '@/lib/adminAuth';
import {
  IDLE_LIMIT_MS,
  localStore,
  placeOf,
  signedOutIdle,
  writeLastActive,
} from '@/lib/idleSignOut';
import { staffShown } from '@/lib/staffSwitch';
import type { AdminSession } from '@/types/admin';
import { ApiTestProvider } from '../apiState';

/*
 * Locking a shared staff device and opening it with a PIN (backend ADR-130): several people's
 * sign-ins on one device, at most one open; the locked screen; what an idle screen does.
 */

const api = vi.hoisted(() => ({
  lockAdminSession: vi.fn(),
  unlockAdminSession: vi.fn(),
  endAdminSession: vi.fn(),
}));
vi.mock('@/api/endpoints/staff', () => ({ staffApi: api }));
const load = vi.hoisted(() => vi.fn());
vi.mock('@/lib/staffSwitch', async (original) => ({
  ...(await original<typeof import('@/lib/staffSwitch')>()),
  loadStaffPage: load,
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/dashboard/',
}));

const refusal = (status: number, body?: ApiErrorBody) => new ApiError(status, 'x', body);
const later = () => Date.now() + 3_600_000;
const session = (id: string, over: Partial<AdminSession> = {}): AdminSession => ({
  token: `token-${id}`,
  admin: { id, name: id, email: `${id}@x.dev`, phone: '+9779800000000' },
  expiresAt: later(),
  pinSet: true,
  ...over,
});
/** Signs someone in at a branch and locks their page. */
function lockOn(id: string, path: string, branch = 'ktm-thamel') {
  signInAdmin(session(id));
  selectAdminBranch(branch);
  window.history.replaceState(null, '', path);
  lockStaff('Thamel');
}
const names = () => lockedStaff().map((p) => p.session.admin.name);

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
beforeEach(() => {
  window.localStorage.clear();
  vi.resetAllMocks();
  api.lockAdminSession.mockResolvedValue(undefined);
  api.unlockAdminSession.mockResolvedValue({ expiresAt: later() + 5, pinSet: true });
  api.endAdminSession.mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe('the people on one device', () => {
  it('lock one after another, and only the one who opens it is signed in', async () => {
    lockOn('Sita', '/admin/dashboard/tables/?table=5');
    expect(adminSession()).toBeNull();
    lockOn('Hari', '/admin/dashboard/payments/', 'ktm-patan');
    expect(names()).toEqual(['Hari', 'Sita']);

    const sita = lockedStaff()[1]!;
    expect(sita).toMatchObject({ path: '/admin/dashboard/tables/?table=5', branch: 'ktm-thamel' });
    const opening = vi.fn(() => expect(adminSession()).toBeNull());
    await unlockStaff(sita, '4826', opening);
    expect(api.unlockAdminSession).toHaveBeenCalledWith('token-Sita', { pin: '4826' });
    expect(opening).toHaveBeenCalledOnce();
    expect(adminSession()?.admin.name).toBe('Sita');
    expect(selectedAdminBranchId()).toBe('ktm-thamel');
    expect(names()).toEqual(['Hari']);
  });

  it('gives the same list until something changes, and leaves out ended sign-ins', () => {
    lockOn('Sita', '/admin/dashboard/');
    expect(lockedStaff()).toBe(lockedStaff());
    expect(lockedStaff(later() + 1000)).toEqual([]);
    window.localStorage.setItem('olive.admin.locked.v1', '[{"path":"https://example.com/"}]');
    expect(lockedStaff()).toEqual([]);
  });

  it('signs in with the password in place of the locked sign-in, back on the same page', () => {
    lockOn('Sita', '/admin/dashboard/orders/');
    signInAdmin(session('Sita', { token: 'new' }));
    expect(names()).toEqual([]);
    expect(placeOf(localStore(), 'Sita', Date.now())?.path).toBe('/admin/dashboard/orders/');
  });

  it('learns from a renewal that a PIN was set or removed elsewhere', () => {
    signInAdmin(session('Sita', { pinSet: undefined }));
    expect(adminPinSet()).toBeUndefined();
    const { expiresAt } = adminSession()!;
    extendAdminSession('token-Sita', expiresAt, false);
    expect(adminPinSet()).toBe(false);
    extendAdminSession('token-Hari', expiresAt, true);
    expect(adminPinSet()).toBe(false);
  });
});

describe('telling the server', () => {
  it('without internet the screen is locked anyway, and the server told later', async () => {
    api.lockAdminSession.mockRejectedValueOnce(refusal(0));
    lockOn('Sita', '/admin/dashboard/');
    await act(async () => undefined);
    expect(lockedStaff()[0]!.pending).toBe(true);
    sendPendingLocks(lockedStaff());
    await waitFor(() => expect(lockedStaff()[0]!.pending).toBe(false));
    sendPendingLocks(lockedStaff());
    expect(api.lockAdminSession).toHaveBeenCalledTimes(2);
  });

  it('signs out instead when the PIN was removed on another device', async () => {
    api.lockAdminSession.mockRejectedValueOnce(refusal(409, { error: 'pin_not_set' }));
    lockOn('Sita', '/admin/dashboard/');
    await waitFor(() => expect(names()).toEqual([]));
    expect(api.endAdminSession).toHaveBeenCalledWith('token-Sita');
  });

  it('never sends the PIN before a lock still on its way', async () => {
    let arrive = () => {};
    api.lockAdminSession.mockReturnValueOnce(new Promise<void>((done) => (arrive = done)));
    lockOn('Sita', '/admin/dashboard/');
    const opened = unlockStaff(lockedStaff()[0]!, '4826', () => undefined);
    await act(async () => undefined);
    expect(api.unlockAdminSession).not.toHaveBeenCalled();
    arrive();
    await opened;
    expect(adminSession()?.admin.name).toBe('Sita');
  });

  it('locks here when the server says the sign-in is locked, and forgets no one', async () => {
    signInAdmin(session('Sita'));
    const client = makeQueryClient();
    await client
      .fetchQuery({
        queryKey: ['x'],
        queryFn: () => Promise.reject(refusal(403, { error: 'session_locked' })),
      })
      .catch(() => undefined);
    expect(adminSession()).toBeNull();
    expect(names()).toEqual(['Sita']);
  });
});

describe('the locked screen', () => {
  const show = () => {
    const onPassword = vi.fn();
    render(
      <ApiTestProvider>
        <LockScreen onPassword={onPassword} />
      </ApiTestProvider>,
    );
    return onPassword;
  };
  const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const type = (pin: string) => [...pin].forEach((digit) => tap(digit));

  it('one tap on a name, the PIN, and back to that person’s page', async () => {
    lockOn('Sita', '/admin/dashboard/tables/?table=5');
    lockOn('Hari', '/admin/dashboard/payments/');
    staffShown('Hari');
    show();
    expect(screen.getByRole('heading', { name: 'Thamel is locked' })).toBeInTheDocument();
    tap(/Sita/);
    type('4826');
    await waitFor(() => expect(adminSession()?.admin.name).toBe('Sita'));
    // Someone else's page: loaded from scratch, so nothing of Hari's is left.
    expect(load).toHaveBeenCalledWith('/admin/dashboard/tables/?table=5');
  });

  it('the same person’s own page just shows again', async () => {
    staffShown('Sita');
    lockOn('Sita', '/admin/dashboard/payments/');
    show();
    // Alone on the device: no name to tap.
    type('4826');
    await waitFor(() => expect(adminSession()?.admin.name).toBe('Sita'));
    expect(load).not.toHaveBeenCalled();
  });

  it('takes the keyboard too, and puts a digit right', async () => {
    lockOn('Sita', '/admin/dashboard/');
    show();
    const pad = screen.getByRole('button', { name: '1' }).closest('[tabindex]')!;
    for (const key of ['4', '9', 'Backspace', '8', 'x', '2', '6']) fireEvent.keyDown(pad, { key });
    await waitFor(() =>
      expect(api.unlockAdminSession).toHaveBeenCalledWith('token-Sita', { pin: '4826' }),
    );
  });

  it('says how many tries are left; after the last, the password', async () => {
    api.unlockAdminSession.mockRejectedValueOnce(
      refusal(401, { error: 'wrong_pin', attemptsLeft: 1 }),
    );
    lockOn('Sita', '/admin/dashboard/');
    const onPassword = show();
    type('1111');
    await screen.findByText('Wrong PIN. 1 try left, then your password is needed.');
    expect(adminSession()).toBeNull();
    api.unlockAdminSession.mockRejectedValueOnce(
      refusal(401, { error: 'wrong_pin', attemptsLeft: 0 }),
    );
    type('2222');
    await waitFor(() =>
      expect(onPassword).toHaveBeenCalledWith({ identity: 'Sita@x.dev', reason: 'tooMany' }),
    );
    expect(names()).toEqual([]);
  });

  it('stays locked without internet, and says so', async () => {
    api.unlockAdminSession.mockRejectedValueOnce(refusal(0));
    lockOn('Sita', '/admin/dashboard/');
    show();
    type('4826');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(names()).toEqual(['Sita']);
    expect(screen.getByText('0 of 4 digits typed')).toBeInTheDocument();
  });

  it('someone else, a forgotten PIN, and signing out of this device', () => {
    lockOn('Sita', '/admin/dashboard/');
    const onPassword = show();
    tap('Sign in as someone else');
    expect(onPassword).toHaveBeenLastCalledWith({});
    tap('Forgot your PIN? Use your password');
    expect(onPassword).toHaveBeenLastCalledWith({ identity: 'Sita@x.dev' });
    expect(names()).toEqual(['Sita']);
    tap('Sign out Sita');
    expect(api.endAdminSession).toHaveBeenCalledWith('token-Sita');
    expect(names()).toEqual([]);
  });
});

describe('a screen nobody uses for 30 minutes', () => {
  const leaveIdle = (pinSet: boolean) => {
    vi.useFakeTimers();
    signInAdmin(session('Sita', { pinSet }));
    selectAdminBranch('ktm-thamel');
    window.history.replaceState(null, '', '/admin/dashboard/orders/');
    writeLastActive(localStore(), Date.now());
    render(
      <ApiTestProvider>
        <IdleSignOut branchName="Thamel" />
      </ApiTestProvider>,
    );
    act(() => void vi.advanceTimersByTime(IDLE_LIMIT_MS + 1000));
  };

  it('locks for someone with a PIN', () => {
    leaveIdle(true);
    expect(adminSession()).toBeNull();
    expect(lockedStaff()[0]).toMatchObject({
      branchName: 'Thamel',
      path: '/admin/dashboard/orders/',
    });
    expect(api.endAdminSession).not.toHaveBeenCalled();
    expect(signedOutIdle(localStore())).toBe(false);
    expect(selectedAdminBranchId()).toBe('ktm-thamel');
  });

  it('signs out anyone without, as before', () => {
    leaveIdle(false);
    expect(adminSession()).toBeNull();
    expect(names()).toEqual([]);
    expect(api.endAdminSession).toHaveBeenCalledWith('token-Sita');
    expect(signedOutIdle(localStore())).toBe(true);
    expect(router.replace).toHaveBeenCalledWith('/admin/login/');
  });
});
