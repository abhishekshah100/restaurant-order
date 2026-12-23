import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isBackendRequest } from '@/api/backend';
import { api } from '@/api/endpoints';
import type { ClientDetail, FeatureInfo, PackagePlan } from '@/api/contracts';
import {
  addDays,
  byCatalog,
  changesOf,
  dateField,
  downgradeOf,
  draftOf,
  endOfDay,
  FEATURE_PARENT,
  listPriceOf,
  localInputOf,
  matchesFilter,
  nextTermEnd,
  offered,
  priceOf,
  termEnd,
  withPackage,
} from '@/lib/platform';

/*
 * The platform console: its requests go to the backend with the platform key (never a staff
 * token); Save sends only what changed, and picking a package brings its limits and features;
 * a downgrade lists what the client would go over or lose.
 */

const BACKEND = 'http://localhost:4000/v1';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', BACKEND);
  fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(json({ success: true, data: [] })),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const basic: PackagePlan = {
  code: 'basic',
  name: 'Basic',
  position: 2,
  prices: { yearly: 9000, halfYearly: 5000, extraBranch: null },
  limits: {
    staff: 5,
    branches: 1,
    floors: 2,
    tables: 20,
    dishes: 300,
    stations: null,
    reportDays: 30,
  },
  features: ['ordering', 'takeaway', 'reports'],
  hidden: false,
};

const platinum: PackagePlan = {
  code: 'platinum',
  name: 'Platinum',
  position: 4,
  prices: { yearly: 36000, halfYearly: 20000, extraBranch: 15000 },
  limits: {
    staff: null,
    branches: null,
    floors: null,
    tables: null,
    dishes: null,
    stations: null,
    reportDays: null,
  },
  features: ['ordering', 'takeaway', 'reports', 'inventory', 'reservations'],
  hidden: false,
};

const client: ClientDetail = {
  id: 'r1',
  name: 'Thamel Café',
  createdAt: '2026-11-01T00:00:00.000Z',
  branches: [
    {
      id: 'ktm-thamel',
      name: 'Thamel',
      city: 'Kathmandu',
      createdAt: '2026-11-01T00:00:00.000Z',
      tables: 18,
      dishes: 240,
      staff: 11,
      orders: 520,
    },
  ],
  plan: { code: 'platinum', name: 'Platinum' },
  billingCycle: 'yearly',
  status: 'active',
  endsAt: null,
  lockAt: null,
  suspension: null,
  planChange: null,
  locked: { branches: 0, staff: 0, tables: 0, dishes: 0 },
  daysLeft: null,
  limits: { ...platinum.limits },
  usage: { staff: 12, branches: 1, floors: 2, tables: 18, dishes: 240, stations: 1 },
  features: [...platinum.features],
  price: 36000,
  listPrice: 36000,
  remindedAt: null,
  contactName: '',
  contactPhone: '',
  demo: false,
  trialEndsAt: null,
  startsAt: null,
  paidUntil: null,
  graceDays: 7,
  suspendedAt: null,
  suspendReason: null,
  customPrice: null,
  priceNote: '',
  contact: { name: '', phone: '', email: '', taxNumber: '' },
  notes: '',
  history: [],
  payments: [],
  addons: [],
};

describe('platform requests', () => {
  it('go to the backend with the platform owner’s one key, never a staff token', async () => {
    expect(isBackendRequest({ method: 'GET', path: 'platform/clients' })).toBe(true);
    expect(isBackendRequest({ method: 'PATCH', path: 'platform/clients/r1' })).toBe(true);
    expect(isBackendRequest({ method: 'POST', path: 'platform/clients/r1/suspend' })).toBe(true);
    expect(isBackendRequest({ method: 'PATCH', path: 'platform/plans/basic' })).toBe(true);
    expect(isBackendRequest({ method: 'PATCH', path: 'platform/settings' })).toBe(true);
    await api.platformClients('the-key');
    await api.updatePlatformClient('the-key', 'r1', { by: 'Abhishek', limits: { staff: 8 } });
    const [list, update] = fetchMock.mock.calls;
    expect(list?.[0]).toBe(`${BACKEND}/platform/clients`);
    expect(new Headers(list?.[1]?.headers).get('X-Dev-Key')).toBe('the-key');
    expect(new Headers(update?.[1]?.headers).get('Authorization')).toBeNull();
    expect(JSON.parse(String(update?.[1]?.body))).toEqual({
      by: 'Abhishek',
      limits: { staff: 8 },
    });
  });
});

describe("a client's changes", () => {
  it('send nothing when nothing changed', () => {
    expect(changesOf(client, draftOf(client), 'A')).toBeNull();
  });

  it('send only what changed, with who made it', () => {
    const draft = draftOf(client);
    draft.limits.staff = 15;
    draft.price = '30,000';
    draft.contact.phone = ' 9801234567 ';
    expect(changesOf(client, draft, 'Abhishek')).toEqual({
      by: 'Abhishek',
      limits: { staff: 15 },
      price: 30000,
      contact: { phone: '9801234567' },
    });
  });

  it('bring a picked package with all its limits and features', () => {
    const draft = withPackage(draftOf(client), basic);
    expect(draft.limits).toEqual(basic.limits);
    const body = changesOf(client, draft, 'A');
    expect(body?.plan).toBe('basic');
    expect(body?.limits).toEqual(basic.limits);
    expect(body?.features).toEqual(['ordering', 'takeaway', 'reports']);
  });

  it("bring the client's add-ons on top of a picked package, as the server does (ADR-111)", () => {
    const addon = (over: object) => ({
      id: 'x',
      code: 'x',
      name: 'x',
      quantity: 1,
      prices: { yearly: 1, halfYearly: 1 },
      limit: null,
      feature: null,
      by: 'A',
      at: '2026-12-01T00:00:00Z',
      ...over,
    });
    const addons = [
      addon({ limit: { key: 'tables', amount: 10 }, quantity: 2 }),
      addon({ limit: { key: 'branches', amount: 1 } }),
      addon({ feature: 'inventory' }),
    ];
    const draft = withPackage(draftOf(client), basic, addons);
    expect(draft.limits.tables).toBe((basic.limits.tables ?? 0) + 20);
    expect(draft.limits.branches).toBe((basic.limits.branches ?? 0) + 1);
    expect(draft.features).toEqual(['ordering', 'takeaway', 'reports', 'inventory']);
    // Unlimited stays unlimited.
    const open = withPackage(
      draftOf(client),
      { ...basic, limits: { ...basic.limits, tables: null } },
      addons,
    );
    expect(open.limits.tables).toBeNull();
    // What a downgrade would switch off leaves out what an add-on keeps on.
    expect(downgradeOf(client, draft)?.featuresOff).toEqual(['reservations']);
  });

  it('list what a downgrade goes over and switches off', () => {
    expect(downgradeOf(client, draftOf(client))).toBeNull();
    expect(downgradeOf(client, withPackage(draftOf(client), basic))).toEqual({
      over: [{ limit: 'staff', used: 12, max: 5 }],
      featuresOff: ['inventory', 'reservations'],
    });
  });
});

describe('prices and dates', () => {
  it('read typed rupees', () => {
    expect(priceOf('')).toBeNull();
    expect(priceOf('9,000')).toBe(9000);
    expect(priceOf('9.5')).toBeNaN();
  });

  it('price extra branches as the server does', () => {
    expect(listPriceOf(platinum, 'yearly', 3)).toBe(36000 + 2 * 15000);
    expect(listPriceOf(platinum, 'halfYearly', 2)).toBe(20000 + 8300);
    expect(listPriceOf(basic, 'yearly', 3)).toBe(9000);
  });

  it('run a date to the end of that day, and back', () => {
    const iso = endOfDay('2026-12-31');
    expect(iso).not.toBeNull();
    expect(dateField(iso)).toBe('2026-12-31');
    expect(endOfDay('')).toBeNull();
  });

  it('add days from the date, or from today once it has passed', () => {
    const today = new Date(2026, 10, 26, 10);
    expect(addDays('2026-12-01', 15, today)).toBe('2026-12-16');
    expect(addDays('2026-11-01', 7, today)).toBe('2026-12-03');
    expect(addDays('', 30, today)).toBe('2026-12-26');
  });

  it('end a term the day before a year or six months on', () => {
    expect(termEnd('2026-11-26', 'yearly')).toBe('2027-11-25');
    expect(termEnd('2026-11-26', 'halfYearly')).toBe('2027-05-25');
  });
});

describe('recording a payment', () => {
  it('extends one cycle from the end while it runs, else from the day paid', () => {
    const running = new Date(2027, 0, 31, 23, 59).toISOString();
    expect(new Date(nextTermEnd(running, '2026-12-20', 'yearly'))).toEqual(
      new Date(2028, 0, 31, 23, 59),
    );
    // Six months from 31 January: the end of July.
    expect(new Date(nextTermEnd(running, '2026-12-20', 'halfYearly'))).toEqual(
      new Date(2027, 6, 31, 23, 59),
    );
    const ended = new Date(2026, 9, 1).toISOString();
    expect(new Date(nextTermEnd(ended, '2026-11-26', 'yearly'))).toEqual(
      new Date(2027, 10, 26, 12),
    );
    expect(new Date(nextTermEnd(null, '2026-11-26', 'halfYearly'))).toEqual(
      new Date(2027, 4, 26, 12),
    );
  });
});

describe('the list', () => {
  it('counts trials and terms ending within 15 days as ending soon', () => {
    expect(matchesFilter({ ...client, status: 'trial', daysLeft: 12 }, 'endingSoon')).toBe(true);
    expect(matchesFilter({ ...client, status: 'active', daysLeft: 40 }, 'endingSoon')).toBe(false);
    expect(matchesFilter({ ...client, status: 'grace', daysLeft: -2 }, 'endingSoon')).toBe(false);
    expect(matchesFilter(client, 'all')).toBe(true);
  });
});

describe('the feature catalog', () => {
  const feature = (key: string, hidden = false): FeatureInfo => ({
    key,
    name: key,
    description: '',
    group: 'advanced',
    builtIn: true,
    used: 0,
    hidden,
  });
  const catalog = [feature('ordering'), feature('assignWaiter', true), feature('refunds')];

  it('offers no hidden feature, on a package, a client or a list', () => {
    expect(offered(catalog).map((f) => f.key)).toEqual(['ordering', 'refunds']);
    expect(byCatalog(['refunds', 'assignWaiter', 'ordering'], catalog).map((f) => f.key)).toEqual([
      'ordering',
      'refunds',
    ]);
  });

  it("knows the parts of ordering, the report and inventory (the backend's FEATURE_PARENT)", () => {
    expect(FEATURE_PARENT).toEqual({
      waiterRequests: 'ordering',
      orderTracking: 'ordering',
      refunds: 'ordering',
      assignWaiter: 'ordering',
      splitPayment: 'ordering',
      billOptions: 'ordering',
      discounts: 'ordering',
      cashRegister: 'ordering',
      kitchenStock: 'ordering',
      kitchenActivity: 'ordering',
      prepStations: 'ordering',
      salesAdvanced: 'reports',
      promoCodes: 'offers',
      inventoryAdvanced: 'inventory',
    });
  });
});

describe('a planned suspension', () => {
  it("fills the date field on this device's clock, and reads back the same moment", () => {
    const iso = new Date(2026, 11, 5, 21, 0).toISOString();
    expect(localInputOf(iso)).toBe('2026-12-05T21:00');
    expect(new Date(localInputOf(iso)).toISOString()).toBe(iso);
  });
});
