import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Every endpoint the app calls goes to restaurant-backend when it's configured. A route missing
 * from api/backend.ts stays on the demo data without a sound, and the screen says it worked:
 * "Mark made" did that (audit H8). So each endpoint function is called here with stand-in
 * values, and the request it would send must be one the backend list serves.
 */

const sent: { name: string; method: string; path: string }[] = [];
let calling = '';
vi.mock('@/api/client', async (original) => {
  const real = await original<typeof import('@/api/client')>();
  const record = (method: string) => (path: string) => {
    sent.push({ name: calling, method, path });
    return Promise.resolve(undefined);
  };
  return {
    ...real,
    apiGet: record('GET'),
    apiPost: record('POST'),
    apiPatch: record('PATCH'),
    apiDelete: record('DELETE'),
    // Files (photos, exports) are fetched from the backend directly, never from the demo data.
    backendBlob: record('FILE'),
  };
});

/** Endpoints whose path names an action, called with each; and one that takes a list. */
const ACTIONS: Record<string, unknown[][]> = {
  cartSuggestions: [['b', ['dal-makhani']]],
  rotaWeekAction: ['copy', 'clear', 'publish'].map((a) => ['t', 'b', a, '2026-12-14']),
  timeOffAction: ['cancel', 'decide'].map((a) => ['t', 'b', 'id', a]),
  swapAction: ['respond', 'cancel', 'decide'].map((a) => ['t', 'b', 'id', a]),
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the backend route list', () => {
  it('serves every endpoint the app calls', async () => {
    vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', 'http://localhost:4000/v1');
    const { api } = await import('@/api/endpoints');
    const { isBackendRequest } = await import('@/api/backend');
    const silent: string[] = [];
    for (const [name, fn] of Object.entries(api)) {
      calling = name;
      const before = sent.length;
      for (const args of ACTIONS[name] ?? [['t', 'b', 'x', 'x', 'x', 'x']]) {
        // Some read the (stand-in) answer and throw after sending: the request is what counts.
        await (async () => (fn as (...a: unknown[]) => unknown)(...args))().catch(() => undefined);
      }
      if (sent.length === before) silent.push(name);
    }
    expect(silent).toEqual([]);
    const missing = sent
      .filter((s) => s.method !== 'FILE')
      .filter(
        (s) =>
          !isBackendRequest({
            method: s.method as 'GET' | 'POST' | 'PATCH' | 'DELETE',
            path: s.path.split('?')[0] ?? '',
          }),
      )
      .map((s) => `${s.name}: ${s.method} ${s.path}`);
    expect(missing).toEqual([]);
    // Most of the list is reached this way.
    expect(sent.length).toBeGreaterThan(250);
  });
});
