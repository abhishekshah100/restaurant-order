import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { knownBranchId } from '@/api/branchScope';
import { apiGet } from '@/api/client';
import { earlyReadsScript } from '@/api/earlyReadsScript';
import { selectAdminBranch, signInAdmin } from '@/lib/adminAuth';
import { STORAGE_KEYS, writeJSON } from '@/lib/storage';
import type { AdminSession } from '@/types/admin';

/*
 * The small script in every page's <head> asks for what the page starts with while the app's own
 * scripts still download (api/earlyReadsScript), and the app takes those answers (api/earlyReads).
 */

const BACKEND = 'http://localhost:4000/v1';
const MINUTE = 60_000;
/** The backend's answer: what was asked for, so a test sees whose answer it got. */
const answer = (url: string, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ success: true, data: { asked: url } }), { headers });

let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
/** What was asked, as "/branches/ktm/menu" or "Bearer t0k /admin/branches". */
const asked = () =>
  fetchMock.mock.calls.map(([url, init]) => {
    const signIn = new Headers(init?.headers).get('Authorization');
    return `${signIn ? `${signIn} ` : ''}${url.replace(BACKEND, '')}`;
  });

/** Opens the page: its own script runs, as the browser runs it (on its own, without the app). */
function openPage(url: string) {
  window.history.replaceState(null, '', url);
  const early = earlyReadsScript();
  if (!early) throw new Error('expected a script');
  new Function(early.script)();
}

const guestAt = (branchId?: string) => {
  writeJSON(STORAGE_KEYS.session, {
    id: 's1',
    ...(branchId ? { branchId } : {}),
    mode: 'dineIn',
    table: 3,
    startedAt: Date.now() - MINUTE,
    expiresAt: Date.now() + 60 * MINUTE,
  });
};
const staffAt = (branchId: string, session: Partial<AdminSession> = {}) => {
  signInAdmin({
    token: 't0k',
    expiresAt: Date.now() + 60 * MINUTE,
    admin: { id: 'u1', name: 'Maya', email: 'maya@example.com', phone: '' },
    ...session,
  } as AdminSession);
  selectAdminBranch(branchId);
};

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', `${BACKEND}/`);
  fetchMock = vi.fn((url: string) => Promise.resolve(answer(url)));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  delete window.oliveEarlyReads;
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('what a page asks for as it opens', () => {
  it("a guest page: the outlet, its rules, offers and menu, by the kept session's outlet", () => {
    guestAt('ktm-thamel');
    openPage('/menu/');
    expect(asked()).toEqual([
      '/branches?of=ktm-thamel',
      '/branches/ktm-thamel/config',
      '/branches/ktm-thamel/promotions',
      '/branches/ktm-thamel/menu',
    ]);
  });

  it('the start screen shows no menu; a table’s QR code leads straight to it', () => {
    guestAt('ktm-thamel');
    openPage('/start/');
    expect(asked().some((a) => a.endsWith('/menu'))).toBe(false);
    fetchMock.mockClear();
    openPage('/?branch=ktm-patan&table=4&qr=x');
    expect(asked()).toContain('/branches/ktm-patan/menu');
  });

  it("finds the outlet as the app does: the link's, the session's, the one last visited", () => {
    const outlet = () => asked()[0]?.replace('/branches?of=', '');
    writeJSON(STORAGE_KEYS.lastOutlet, 'last-one');
    openPage('/menu/');
    expect(outlet()).toBe('last-one');
    expect(outlet()).toBe(knownBranchId());

    fetchMock.mockClear();
    guestAt('ktm-thamel');
    openPage('/orders/');
    expect(outlet()).toBe('ktm-thamel');
    expect(outlet()).toBe(knownBranchId());

    fetchMock.mockClear();
    openPage('/?branch=ktm-patan&table=4');
    expect(outlet()).toBe('ktm-patan');
    expect(outlet()).toBe(knownBranchId());
  });

  it("the staff's pages: their branches and the chosen one's rules, with their sign-in", () => {
    staffAt('ktm-thamel');
    const own = [
      'Bearer t0k /admin/branches',
      '/branches?of=ktm-thamel',
      '/branches/ktm-thamel/config',
    ];
    openPage('/admin/dashboard/orders/');
    expect(asked()).toEqual(own);
    fetchMock.mockClear();
    openPage('/admin/kitchen-dashboard/');
    expect(asked()).toEqual(own);
  });

  it.each(['/admin/login/', '/admin/select-branch/', '/platform/', '/privacy/', '/dev-setup/'])(
    'nothing on %s',
    (page) => {
      staffAt('ktm-thamel');
      guestAt('ktm-thamel');
      openPage(page);
      expect(asked()).toEqual([]);
    },
  );

  it('nothing without an outlet, with an odd one, or once the sign-in has ended', () => {
    openPage('/menu/');
    openPage('/menu/?branch=..%2Fadmin');
    staffAt('ktm-thamel', { expiresAt: Date.now() - 1 });
    openPage('/admin/dashboard/');
    expect(asked()).toEqual([]);
  });

  it('nothing at all without a backend (the mock)', () => {
    vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', '');
    expect(earlyReadsScript()).toBeNull();
  });
});

describe('the app takes the early answers', () => {
  const MENU = 'branches/ktm-thamel/menu';

  it('once: the next read asks the server', async () => {
    guestAt('ktm-thamel');
    openPage('/menu/');
    fetchMock.mockClear();
    expect(await apiGet(MENU)).toEqual({ asked: `${BACKEND}/${MENU}` });
    expect(fetchMock).not.toHaveBeenCalled();
    await apiGet(MENU);
    expect(asked()).toEqual([`/${MENU}`]);
  });

  it("never gives one person's answer to another", async () => {
    staffAt('ktm-thamel');
    openPage('/admin/dashboard/');
    fetchMock.mockClear();
    await apiGet('admin/branches', { headers: { Authorization: 'Bearer someone-else' } });
    expect(asked()).toEqual(['Bearer someone-else /admin/branches']);
    fetchMock.mockClear();
    await apiGet('admin/branches', { headers: { Authorization: 'Bearer t0k' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks as usual when no answer came, or it came too long ago', async () => {
    guestAt('ktm-thamel');
    fetchMock.mockRejectedValue(new TypeError('offline'));
    openPage('/menu/');
    fetchMock.mockImplementation((url) => Promise.resolve(answer(url)));
    fetchMock.mockClear();
    await apiGet(MENU);
    expect(asked()).toEqual([`/${MENU}`]);

    vi.useFakeTimers({ toFake: ['Date'] });
    openPage('/menu/');
    await Promise.all(Object.values(window.oliveEarlyReads ?? {}));
    fetchMock.mockClear();
    vi.setSystemTime(Date.now() + MINUTE);
    await apiGet(MENU);
    expect(asked()).toEqual([`/${MENU}`]);
  });

  it('passes a refusal on as the server gave it', async () => {
    staffAt('ktm-thamel');
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ success: false, error: { code: 'unauthorized' } }), {
          status: 401,
        }),
      ),
    );
    openPage('/admin/dashboard/');
    await expect(
      apiGet('admin/branches', { headers: { Authorization: 'Bearer t0k' } }),
    ).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
    expect(asked()).toHaveLength(3);
  });

  it("compares the server's clock with when the answer came, not when the app took it", async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-31T08:00:00Z') });
    const createdAt = Date.now() - MINUTE;
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ success: true, data: { createdAt } }), {
          headers: { Date: new Date().toUTCString() },
        }),
      ),
    );
    guestAt('ktm-thamel');
    openPage('/menu/');
    await Promise.all(Object.values(window.oliveEarlyReads ?? {}));
    // The app's scripts took 12 seconds: the clocks still agree.
    vi.setSystemTime(Date.now() + 12_000);
    expect(await apiGet(MENU)).toEqual({ createdAt });
  });
});
