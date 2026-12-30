import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiDelete, apiGet, apiPatch, apiPost, ApiError, invalidFields } from '@/api/client';
import { isBackendRequest } from '@/api/backend';
import { makeQueryClient } from '@/api/queryClient';
import { adminSession, signInAdmin } from '@/lib/adminAuth';

/*
 * The transport with NEXT_PUBLIC_BACKEND_URL set: the endpoints restaurant-backend serves go to
 * it and its envelope is read into the contract's shapes; failures become ApiErrors the screens
 * already handle; everything else stays on the mock.
 */

const BACKEND = 'http://localhost:4000/v1';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', `${BACKEND}/`);
  vi.stubEnv('NEXT_PUBLIC_API_MOCK_LATENCY_MS', '0');
  fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(json({ success: true, data: null })),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('which requests go to the backend', () => {
  it('sends the routes it serves, and nothing else', () => {
    expect(isBackendRequest({ method: 'POST', path: 'admin/sessions' })).toBe(true);
    expect(isBackendRequest({ method: 'PATCH', path: 'admin/branches/ktm-thamel/settings' })).toBe(
      true,
    );
    expect(isBackendRequest({ method: 'GET', path: 'branches' })).toBe(true);
    expect(isBackendRequest({ method: 'GET', path: 'branches/blr/status' })).toBe(true);
    expect(isBackendRequest({ method: 'GET', path: 'branches/blr/menu' })).toBe(true);
    expect(
      isBackendRequest({
        method: 'PATCH',
        path: 'admin/branches/blr/menu/dishes/dahi-kebab/availability',
      }),
    ).toBe(true);
    expect(isBackendRequest({ method: 'GET', path: 'branches/blr/promotions' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'promos/validate' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'delivery/quote' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'sessions' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'otp/verify' })).toBe(true);
    // Orders, payments, the floor, requests and bookings: all on the backend (Module 5).
    expect(isBackendRequest({ method: 'POST', path: 'orders' })).toBe(true);
    expect(isBackendRequest({ method: 'GET', path: 'orders/A105?sessionId=x' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'payments' })).toBe(true);
    expect(isBackendRequest({ method: 'GET', path: 'admin/branches/blr/tables/12' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'admin/branches/blr/orders/phone' })).toBe(
      true,
    );
    expect(isBackendRequest({ method: 'POST', path: 'admin/branches/blr/orders/counter' })).toBe(
      true,
    );
    expect(
      isBackendRequest({ method: 'PATCH', path: 'admin/branches/blr/reservations/R1001/status' }),
    ).toBe(true);
    expect(
      isBackendRequest({ method: 'POST', path: 'platform/clients/c1/plan-change/cancel' }),
    ).toBe(true);
    // The drawn order history stays the dummy JSON.
    expect(isBackendRequest({ method: 'GET', path: 'orders' })).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', '');
    expect(isBackendRequest({ method: 'GET', path: 'branches' })).toBe(false);
  });
});

describe('the backend transport', () => {
  it('returns the data of a success, sending JSON with the bearer token', async () => {
    fetchMock.mockResolvedValueOnce(json({ success: true, data: { branches: [{ id: 'blr' }] } }));
    const res = await apiGet('admin/branches', { headers: { Authorization: 'Bearer t0k' } });
    expect(res).toEqual({ branches: [{ id: 'blr' }] });
    const [url, init] = fetchMock.mock.lastCall ?? [];
    expect(url).toBe(`${BACKEND}/admin/branches`);
    expect(init?.headers).toMatchObject({
      Accept: 'application/json',
      Authorization: 'Bearer t0k',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    // TanStack Query is the cache: the browser always asks the backend (it may only confirm,
    // with a 304, a guest read it holds).
    expect(init?.cache).toBe('no-cache');

    fetchMock.mockResolvedValueOnce(json({ success: true, data: { status: 'paused' } }));
    await apiPatch('admin/branches/blr/status', { status: 'paused', minutes: 15 });
    expect(fetchMock.mock.lastCall?.[1]).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ status: 'paused', minutes: 15 }),
      headers: { 'Content-Type': 'application/json' },
    });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(apiDelete('admin/branches/blr')).resolves.toBeUndefined();
  });

  it('downloads the code that words orders for orders only, so other answers never wait', async () => {
    const downloaded = vi.fn();
    vi.doMock('@/api/backendAnswers', () => {
      downloaded();
      return { adaptBackendAnswer: (_request: unknown, data: unknown) => Promise.resolve(data) };
    });
    vi.resetModules();
    const { apiGet: get } = await import('@/api/client');
    fetchMock.mockImplementation(() => Promise.resolve(json({ success: true, data: { a: 1 } })));
    expect(await get('branches/blr/menu')).toEqual({ a: 1 });
    await get('admin/branches/blr/orders/history?from=2026-12-01');
    await get('admin/branches/blr/service/summary');
    expect(downloaded).not.toHaveBeenCalled();
    await get('orders/A105?sessionId=x');
    expect(downloaded).toHaveBeenCalledOnce();
    vi.doUnmock('@/api/backendAnswers');
  });

  it("turns an error into the contract's ApiError, with its extras", async () => {
    const tables = [{ number: 3, reason: 'openOrder', change: 'removed' }];
    fetchMock.mockResolvedValueOnce(
      json(
        {
          success: false,
          error: { code: 'table_in_use', message: 'Some tables…', details: { tables } },
        },
        409,
      ),
    );
    await expect(apiPatch('admin/branches/blr/floors', { floors: [] })).rejects.toMatchObject({
      status: 409,
      code: 'table_in_use',
      body: { error: 'table_in_use', tables },
    });

    // Validation issues come as a list: kept as `fields`, the body's paths read by invalidFields.
    const fields = [
      { in: 'body', path: 'phone', message: 'a phone number with its country code' },
      { in: 'params', path: 'branchId', message: 'Invalid' },
    ];
    fetchMock.mockResolvedValueOnce(
      json({ success: false, error: { code: 'invalid_request', details: fields } }, 400),
    );
    const invalid = await apiPost('admin/sessions', {}).catch((e: unknown) => e);
    expect(invalid).toMatchObject({ status: 400, body: { error: 'invalid_request', fields } });
    expect(invalidFields(invalid)).toEqual(['phone']);
  });

  it('turns no answer, a timeout or a proxy error page into an ApiError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const offline = await apiGet('branches').catch((e: unknown) => e);
    expect(offline).toBeInstanceOf(ApiError);
    expect(offline).toMatchObject({ status: 0, isNetworkError: true, code: undefined });

    fetchMock.mockResolvedValueOnce(new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(apiGet('branches')).rejects.toMatchObject({ status: 502, code: undefined });
  });

  it('leaves the endpoints the backend does not serve on the mock', async () => {
    await apiGet('restaurant').catch(() => undefined);
    expect(fetchMock.mock.lastCall?.[0]).toBe('/api/restaurant.json');
  });
});

describe('a device whose clock is off', () => {
  const HOUR = 3_600_000;
  const SERVER_NOW = Date.parse('2026-10-20T10:00:00Z');
  const fromServer = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', Date: new Date(SERVER_NOW).toUTCString() },
    });

  it("moves a session's times onto the device's clock, a day behind the server's", async () => {
    vi.useFakeTimers({ now: SERVER_NOW - 24 * HOUR, toFake: ['Date'] });
    fetchMock.mockResolvedValueOnce(
      fromServer({
        success: true,
        data: { id: 't', table: 5, startedAt: SERVER_NOW, expiresAt: SERVER_NOW + 6 * HOUR },
      }),
    );
    try {
      await expect(apiPost('sessions', { mode: 'takeaway' })).resolves.toEqual({
        id: 't',
        table: 5,
        startedAt: SERVER_NOW - 24 * HOUR,
        expiresAt: SERVER_NOW - 18 * HOUR,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("moves an error's resend time too, and leaves clocks a few seconds apart alone", async () => {
    vi.useFakeTimers({ now: SERVER_NOW + HOUR, toFake: ['Date'] });
    fetchMock.mockResolvedValueOnce(
      fromServer(
        {
          success: false,
          error: { code: 'otp_wrong_code', message: '', details: { resendAt: SERVER_NOW } },
        },
        422,
      ),
    );
    try {
      const error = await apiPost('otp/verify', { code: '000000' }).catch((e: unknown) => e);
      expect((error as ApiError).body).toMatchObject({ resendAt: SERVER_NOW + HOUR });

      vi.setSystemTime(SERVER_NOW + 2_000);
      fetchMock.mockResolvedValueOnce(
        fromServer({ success: true, data: { sentAt: SERVER_NOW, resendAt: SERVER_NOW } }),
      );
      await expect(apiPost('otp', { phone: '9876543210' })).resolves.toEqual({
        sentAt: SERVER_NOW,
        resendAt: SERVER_NOW,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('staff sessions across the app', () => {
  it('signs staff out when any request answers unauthorized', async () => {
    signInAdmin({
      token: 't0k',
      admin: { name: 'A', email: 'a@x.dev', phone: '+919800000000' },
      expiresAt: Date.now() + 60_000,
    });
    fetchMock.mockResolvedValueOnce(
      json(
        { success: false, error: { code: 'unauthorized', message: 'Sign in to continue.' } },
        401,
      ),
    );
    const client = makeQueryClient();
    await client
      .fetchQuery({ queryKey: ['admin', 'branches'], queryFn: () => apiGet('admin/branches') })
      .catch(() => undefined);
    expect(adminSession()).toBeNull();
  });

  it('retries once when no answer came back or the server failed, never on a 4xx', async () => {
    const client = makeQueryClient();
    const retry = client.getDefaultOptions().queries?.retry as (n: number, e: Error) => boolean;
    expect(retry(0, new ApiError(0, 'x'))).toBe(true);
    expect(retry(0, new ApiError(503, 'x'))).toBe(true);
    expect(retry(1, new ApiError(503, 'x'))).toBe(false);
    expect(retry(0, new ApiError(404, 'x'))).toBe(false);
  });
});
