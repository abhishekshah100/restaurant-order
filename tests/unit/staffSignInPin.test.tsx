import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AdminAccess } from '@/components/admin/AdminAccess';
import { AdminLogin } from '@/components/admin/AdminLogin';
import { adminPinSet, lockAdmin, selectAdminBranch, signInAdmin } from '@/lib/adminAuth';
import type { AdminSession } from '@/types/admin';
import { ToastProvider } from '@/context/ToastContext';
import { ApiTestProvider } from '../apiState';

/*
 * Signing in with a PIN in mind (backend ADR-130): the offer right after the password, once per
 * person on a device; the names on the sign-in page; the staff pages' guard while locked.
 */

const api = vi.hoisted(() => ({
  createAdminSession: vi.fn(),
  endAdminSession: vi.fn(),
  adminBranches: vi.fn(),
  setPin: vi.fn(),
  lockAdminSession: vi.fn(),
}));
vi.mock('@/api/endpoints', async (original) => {
  const real = await original<typeof import('@/api/endpoints')>();
  return { ...real, api: { ...real.api, ...api } };
});
vi.mock('@/api/endpoints/staff', () => ({ staffApi: api }));
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/dashboard/',
}));

const session = (over: Partial<AdminSession> = {}): AdminSession => ({
  token: 'token-1',
  admin: { id: 'sita', name: 'Sita', email: 'sita@x.dev', phone: '+9779800000000' },
  expiresAt: Date.now() + 3_600_000,
  pinSet: false,
  ...over,
});
const branches = (permissions: string[]) => ({
  // Two, so the next step is the branch picker: an in-app move the test can see.
  branches: ['ktm-thamel', 'ktm-patan'].map((id) => ({ id, name: id, shortName: id, permissions })),
});

beforeEach(() => {
  window.localStorage.clear();
  vi.resetAllMocks();
  api.endAdminSession.mockResolvedValue(undefined);
  api.setPin.mockResolvedValue(undefined);
  api.adminBranches.mockResolvedValue(branches(['orders.view', 'orders.create']));
});

const login = () =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminLogin />
      </ToastProvider>
    </ApiTestProvider>,
  );
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function signIn(given: AdminSession) {
  api.createAdminSession.mockResolvedValue(given);
  fill('Email or mobile number', 'sita@x.dev');
  fill('Password', 'Own-Pass-22');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })));
}
const goneOn = () =>
  waitFor(() => expect(router.replace).toHaveBeenCalledWith('/admin/select-branch/'));

describe('the offer of a PIN after signing in', () => {
  it('sets it with the password just typed, then goes on', async () => {
    login();
    await signIn(session());
    await screen.findByRole('heading', { name: 'Set a PIN for this device?' });
    expect(router.replace).not.toHaveBeenCalled();
    fill('4-digit PIN', '1234');
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));
    expect(screen.getByText(/Too easy to guess/)).toBeInTheDocument();
    fill('4-digit PIN', '4826');
    fill('Type it again', '4827');
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));
    expect(screen.getByText("The two PINs don't match")).toBeInTheDocument();
    expect(api.setPin).not.toHaveBeenCalled();
    fill('Type it again', '4826');
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));
    await goneOn();
    expect(api.setPin).toHaveBeenCalledWith('token-1', {
      currentPassword: 'Own-Pass-22',
      pin: '4826',
    });
    expect(adminPinSet()).toBe(true);
  });

  it('isn’t made again to someone who said not now', async () => {
    const first = login();
    await signIn(session());
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await goneOn();
    first.unmount();
    window.localStorage.removeItem('olive.admin.session.v1');
    router.replace.mockClear();
    login();
    await signIn(session({ token: 'token-2' }));
    await goneOn();
    expect(screen.queryByText('Set a PIN for this device?')).toBeNull();
  });

  it.each([
    ['has one', session({ pinSet: true }), ['orders.view']],
    ["can't have one", session({ pinSet: undefined }), ['orders.view']],
    ['only uses the kitchen screen, which never locks', session(), ['kitchen.update']],
  ])('isn’t made to someone who %s', async (_who, given, permissions) => {
    api.adminBranches.mockResolvedValue(branches(permissions));
    login();
    await signIn(given);
    await goneOn();
    expect(screen.queryByText('Set a PIN for this device?')).toBeNull();
  });
});

describe('with someone locked on the device', () => {
  const lockSita = () => {
    signInAdmin(session({ pinSet: true }));
    selectAdminBranch('ktm-thamel');
    lockAdmin({ branchName: 'Thamel', path: '/admin/dashboard/', at: Date.now() });
  };

  it('the sign-in page shows the lock first, the form when asked, and the names again', async () => {
    lockSita();
    login();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Forgot your PIN? Use your password' }),
    );
    expect(screen.getByLabelText('Email or mobile number')).toHaveValue('sita@x.dev');
    fireEvent.click(screen.getByRole('button', { name: 'Back to the names' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign in as someone else' }));
    expect(screen.getByLabelText('Email or mobile number')).toHaveValue('');
    // The password again, for Sita: the locked sign-in is replaced, not left behind.
    await signIn(session({ token: 'token-2', pinSet: true }));
    expect(api.endAdminSession).toHaveBeenCalledWith('token-1');
  });

  it('a staff page shows the lock in its place, and nothing of the page', async () => {
    lockSita();
    render(
      <ApiTestProvider>
        <AdminAccess>the page</AdminAccess>
      </ApiTestProvider>,
    );
    await screen.findByRole('heading', { name: 'Thamel is locked' });
    expect(screen.queryByText('the page')).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in as someone else' }));
    expect(router.push).toHaveBeenCalledWith('/admin/login/');
  });
});
