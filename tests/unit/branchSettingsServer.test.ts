import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiResponse } from '@/api/client';
import type {
  AdminBranchesResponse,
  AdminSignInResponse,
  ApiErrorBody,
  BranchSettingsResponse,
} from '@/api/contracts';
import { DEMO_ADMIN } from '@/api/mock/demoAdmin';
import { defaultConfig, orderLine, unitPrice } from '@/lib/cartLine';
import type { AdminBranch, FloorPlanLayout } from '@/types/admin';
import { joinBranch } from '@/lib/branchParts';
import type { Branch, BranchConfig, BranchSummary } from '@/types/branch';
import type { BranchDetails } from '@/types/branchSettings';
import type { Dish, MenuData } from '@/types/menu';
import type { BranchPromotions } from '@/types/promotion';
import type { GuestSession } from '@/types/session';
import { createTestServer, testMenu, testPromotions } from '../apiState';

/*
 * Settings on the mock server: reading and saving a branch's settings (GET and PATCH
 * …/settings) and what follows them (GET /branches, guests' orders); adding a branch as a copy
 * of another (POST /admin/branches) and removing one (DELETE), never the last.
 */

let now = Date.parse('2026-10-15T13:00:00Z'); // Thursday, 6:30 PM in Bengaluru
const server = createTestServer(() => now);
const call = (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
  headers?: Record<string, string>,
) => server({ method, path, body, headers }) as Promise<ApiResponse>;

const BLR = 'admin/branches/blr-indiranagar';
let admin: Record<string, string>;

beforeEach(async () => {
  now = Date.parse('2026-10-15T13:00:00Z');
  window.localStorage.clear();
  window.sessionStorage.clear();
  const res = await call('POST', 'admin/sessions', {
    identity: DEMO_ADMIN.email,
    password: DEMO_ADMIN.password,
  });
  admin = { authorization: `Bearer ${(res.body as AdminSignInResponse).token}` };
});

const settings = async (base = BLR) =>
  (await call('GET', `${base}/settings`, undefined, admin)).body as BranchSettingsResponse;
const save = (body: unknown, base = BLR) => call('PATCH', `${base}/settings`, body, admin);
const guestBranches = async () => (await call('GET', 'branches')).body as BranchSummary[];
/** A branch as the guest app puts it together: its summary and its rules (GET …/config). */
const guestBranch = async (id = 'blr-indiranagar'): Promise<Branch> => {
  const summary = (await guestBranches()).find((b) => b.id === id) as BranchSummary;
  return joinBranch(summary, (await call('GET', `branches/${id}/config`)).body as BranchConfig);
};
const adminBranches = async () =>
  ((await call('GET', 'admin/branches', undefined, admin)).body as AdminBranchesResponse).branches;

const kebab = testMenu('blr-indiranagar').getDish('dahi-kebab') as Dish;

async function guestOrder(branchId = 'blr-indiranagar') {
  const session = (await call('POST', 'sessions', { branchId, mode: 'dineIn', table: 5 }))
    .body as GuestSession;
  await call('POST', 'otp', { sessionId: session.id, phone: '9876543210' });
  await call('POST', 'otp/verify', { sessionId: session.id, phone: '9876543210', code: '123456' });
  const config = defaultConfig(kebab);
  return call('POST', 'orders', {
    sessionId: session.id,
    customerName: 'Rahul Mehta',
    method: 'counter',
    kitchenNote: '',
    lines: [orderLine({ ...config, key: 'k', quantity: 1, unitPrice: unitPrice(kebab, config) })],
    fulfilment: { mode: 'dineIn' },
  });
}

describe('GET and PATCH /admin/branches/:branchId/settings (mock)', () => {
  it("reads the branch's settings and the region's payment choices, for its admins only", async () => {
    const { settings: s, choices } = await settings();
    expect(s.details.shortName).toBe('Udyog Vihar');
    expect(s.hours.days.thu).toEqual([{ opens: '11:00', closes: '21:00' }]);
    expect(s.tax.lines.map((l) => l.rateBp)).toEqual([500]);
    expect(s.delivery.zones).toHaveLength(3);
    expect(choices.payments.checkout.map((c) => c.id)).toEqual(['online', 'counter']);
    expect((await call('GET', `${BLR}/settings`)).status).toBe(401);
    expect((await call('GET', 'admin/branches/nowhere/settings', undefined, admin)).status).toBe(
      403,
    );
  });

  it('saves a section, keeps the others, and guests see it in GET /branches', async () => {
    const before = await settings();
    // GST is charged here, so the GSTIN comes with it (audit H4).
    const tax = { ...before.settings.tax, taxId: '29ABCDE1234F1Z5', serviceChargeBp: 750 };
    const res = await save({ tax });
    expect(res.status).toBe(200);
    const after = res.body as BranchSettingsResponse;
    expect(after.settings.tax.serviceChargeBp).toBe(750);
    expect(after.settings.details).toEqual(before.settings.details);

    const branch = await guestBranch();
    expect(branch.tax.serviceCharge).toEqual({ labelKey: 'serviceCharge', rateBp: 750 });
    // Still the week, with the status on top.
    expect(branch.schedule.days.thu).toEqual([{ opens: '11:00', closes: '21:00' }]);
    expect(branch.status).toBe('open');
  });

  it('saves special dates and delivery hours of its own; guests get each mode’s status', async () => {
    const { settings: s } = await settings();
    const shut = Object.fromEntries(
      Object.keys(s.hours.days).map((d) => [d, []]),
    ) as unknown as typeof s.hours.days;
    const hours = {
      ...s.hours,
      delivery: shut,
      specialDays: [{ from: '2026-11-08', to: '2026-11-09', label: 'Diwali', sessions: [] }],
    };
    expect((await save({ hours })).status).toBe(200);
    const branch = await guestBranch();
    expect(branch.schedule.specialDays).toEqual(hours.specialDays);
    // Dine-in open (6:30 PM), delivery closed all week on its own hours.
    expect(branch.status).toBe('open');
    expect(branch.modeStatus.delivery.status).toBe('closed');
    expect(branch.modeStatus.takeaway.status).toBe('open');
  });

  it("closes the branch on a day it's shut, and guests' orders are refused", async () => {
    const { settings: s } = await settings();
    const hours = {
      ...s.hours,
      days: { ...s.hours.days, thu: [] },
    };
    expect((await save({ hours })).status).toBe(200);
    // Closed by the week until Friday's session (11:00 in Bengaluru).
    const shut = await guestBranch();
    expect(shut).toMatchObject({ status: 'closed', statusUntil: '2026-10-16T05:30:00.000Z' });
    expect(shut.schedule.days.thu).toEqual([]);
    const refused = await guestOrder();
    expect(refused.status).toBe(409);
    expect((refused.body as ApiErrorBody).error).toBe('ordering_unavailable');
    // Staff opening from the admin bar wins for the day.
    await call('PATCH', `${BLR}/status`, { status: 'open' }, admin);
    expect((await guestBranch()).status).toBe('open');
  });

  it('gives new delivery zones ids and turns pickup off', async () => {
    const { settings: s } = await settings();
    const zone = {
      name: 'Old Airport Road',
      areas: ['Murugeshpalya'],
      fee: 59,
      minOrder: 349,
      etaMinutes: 45,
    };
    const res = await save({
      delivery: { ...s.delivery, zones: [...s.delivery.zones, zone] },
      pickup: { ...s.pickup, enabled: false },
    });
    expect(res.status).toBe(200);
    const branch = await guestBranch();
    expect(branch.modes.delivery.zones.at(-1)).toEqual({ id: 'old-airport-road', ...zone });
    expect(branch.modes.takeaway.enabled).toBe(false);
    // Payment methods weren't touched.
    expect(branch.modes.takeaway.payments.map((p) => p.id)).toEqual(['online', 'pickup']);
  });

  it('refuses what the pages would refuse, an unknown section and an empty body', async () => {
    const { settings: s } = await settings();
    const bad = (body: unknown) => save(body).then((r) => r.status);
    expect(await bad({ details: { ...s.details, phone: '+9779852024631' } })).toBe(400);
    expect(await bad({ details: { ...s.details, shortName: 'thamel' } })).toBe(400);
    expect(await bad({ tax: { ...s.tax, lines: [{ ...s.tax.lines[0], rateBp: 9000 }] } })).toBe(
      400,
    );
    expect(
      await bad({
        payments: { ...s.payments, checkout: { methods: ['esewa'], recommended: null } },
      }),
    ).toBe(400);
    expect(await bad({ pickup: { ...s.pickup, slotMinutes: 7 } })).toBe(400);
    expect(await bad({ colour: 'green' })).toBe(400);
    expect(await bad({})).toBe(400);
    expect((await settings()).settings).toEqual(s);
  });
});

describe('proof photos (mock)', () => {
  it('deletes them after 90 days until the owner keeps them, and takes 30 days to 10 years', async () => {
    expect((await settings()).settings.photos).toEqual({ deleteProofsAfterDays: 90 });
    expect((await save({ photos: { deleteProofsAfterDays: null } })).status).toBe(200);
    expect((await settings()).settings.photos).toEqual({ deleteProofsAfterDays: null });
    expect((await save({ photos: { deleteProofsAfterDays: 90 } })).status).toBe(200);
    expect((await settings()).settings.photos).toEqual({ deleteProofsAfterDays: 90 });
    for (const days of [7, 5000, '90']) {
      expect((await save({ photos: { deleteProofsAfterDays: days } })).status).toBe(400);
    }
  });
});

describe('payment QR codes (mock)', () => {
  const image = { src: 'data:image/png;base64,iVBORw0KGgo=', width: 1024, height: 1024 };

  it('saves one for UPI, staff screens get it, and refuses a method the branch has no QR for', async () => {
    expect((await settings()).choices.payments.qr).toEqual(['upi']);
    const res = await save({ paymentQrs: [{ method: 'upi', image, note: ' Olive Table ' }] });
    expect(res.status).toBe(200);
    expect((res.body as BranchSettingsResponse).settings.paymentQrs).toEqual([
      { method: 'upi', image, note: 'Olive Table' },
    ]);
    expect((await guestBranch()).payments.qrCodes).toEqual([
      { method: 'upi', image, note: 'Olive Table' },
    ]);
    expect((await save({ paymentQrs: [{ method: 'esewa', image, note: '' }] })).status).toBe(400);
    expect((await save({ paymentQrs: [] })).status).toBe(200);
    expect((await guestBranch()).payments.qrCodes).toEqual([]);
  });
});

describe('region and services on the mock server', () => {
  it('moves a branch to Nepal: guests get its rules, the choices follow, prices keep numbers', async () => {
    const { settings: s } = await settings();
    const details = {
      ...s.details,
      country: 'NP',
      timezone: 'Asia/Kathmandu',
      locale: 'en-NP',
      currency: 'NPR',
      phone: '+9779852024631',
    };
    const res = await save({ details });
    expect(res.status).toBe(200);
    const after = res.body as BranchSettingsResponse;
    expect(after.choices.payments.checkout.map((c) => c.id)).toContain('esewa');
    expect(after.settings.tax.lines.map((l) => l.id)).toEqual(['vat']);
    const branch = await guestBranch();
    expect(branch).toMatchObject({ country: 'NP', timezone: 'Asia/Kathmandu', locale: 'en-NP' });
    expect(branch.currency.code).toBe('NPR');
    expect(branch.mobile.dialCode).toBe('+977');
    // The phone must carry the new country's code.
    expect((await save({ details: { ...details, phone: '+919811122233' } })).status).toBe(400);
  });

  it('switches services, never all of them', async () => {
    const { settings: s } = await settings();
    expect(s.services).toEqual({
      dineIn: true,
      takeaway: true,
      delivery: true,
      guestChanges: false,
      cleanTables: true,
    });
    expect((await save({ services: { ...s.services, dineIn: false } })).status).toBe(200);
    expect((await guestBranch()).modes.dineIn.enabled).toBe(false);
    // A table's QR code no longer opens a dine-in visit.
    const session = await call('POST', 'sessions', {
      branchId: 'blr-indiranagar',
      mode: 'dineIn',
      table: 5,
    });
    expect(session.status).toBe(400);
    expect(
      (await save({ services: { dineIn: false, takeaway: false, delivery: false } })).status,
    ).toBe(400);
  });
});

describe('POST and DELETE /admin/branches (mock)', () => {
  const details: BranchDetails = {
    name: 'The Olive Table — Sector 29',
    shortName: 'Sector 29',
    city: 'Gurgaon',
    address: 'Sector 29, Gurgaon',
    phone: '+91 98111 22233',
    wifiName: '',
    country: 'IN',
    timezone: 'Asia/Kolkata',
    locale: 'en-IN',
    currency: 'INR',
  };
  const add = (body: unknown) => call('POST', 'admin/branches', body, admin);

  it('adds a branch as a copy of another, with its own details, for guests and staff', async () => {
    const res = await add({ details, copyFrom: 'blr-indiranagar' });
    expect(res.status).toBe(201);
    const created = res.body as AdminBranch;
    expect(created).toMatchObject({
      id: 'gurgaon-sector-29',
      name: 'The Olive Table — Sector 29',
      shortName: 'Sector 29',
      status: 'open',
      currencyCode: 'INR',
    });
    expect((await adminBranches()).map((b) => b.id)).toEqual([
      'blr-indiranagar',
      'ktm-thamel',
      'gurgaon-sector-29',
    ]);

    const branch = await guestBranch('gurgaon-sector-29');
    expect(branch.phone).toBe('+919811122233');
    // The source charges GST without a GSTIN: the new branch doesn't, until it's added (ADR-096).
    const { lines: sourceLines, ...sourceTax } = (await guestBranch()).tax;
    expect(sourceLines.length).toBeGreaterThan(0);
    expect(branch.tax).toMatchObject({
      ...sourceTax,
      lines: [],
      compactLabelKey: 'roundOff',
      invoiceKey: 'billOfSupply',
    });
    expect(branch.image).toBeUndefined();

    // Its menu, promotions and floor plan are the source's.
    const base = `branches/gurgaon-sector-29`;
    const menu = (await call('GET', `${base}/menu`)).body as MenuData;
    expect(menu.dishes.length).toBe(testMenu('blr-indiranagar').dishes.length);
    const promos = (await call('GET', `${base}/promotions`)).body as BranchPromotions;
    expect(promos).toEqual(testPromotions('blr-indiranagar'));
    const floors = (await call('GET', `admin/${base}/floors`, undefined, admin))
      .body as FloorPlanLayout;
    expect(floors.floors.length).toBeGreaterThan(0);

    // Its settings are its own from now on.
    const own = await settings(`admin/${base}`);
    expect(own.settings.details.shortName).toBe('Sector 29');
    await save({ pickup: { ...own.settings.pickup, slotMinutes: 30 } }, `admin/${base}`);
    expect((await guestBranch('gurgaon-sector-29')).modes.takeaway.slotMinutes).toBe(30);
    expect((await guestBranch()).modes.takeaway.slotMinutes).toBe(15);

    // Guests can order there.
    expect((await guestOrder('gurgaon-sector-29')).status).toBe(201);
  });

  it("refuses a short name that's taken, the wrong country code and an unknown source", async () => {
    const status = (body: unknown) => add(body).then((r) => r.status);
    expect(
      await status({ details: { ...details, shortName: 'Thamel' }, copyFrom: 'blr-indiranagar' }),
    ).toBe(400);
    expect(await status({ details: { ...details, country: 'NP' }, copyFrom: 'ktm-thamel' })).toBe(
      400,
    );
    expect(await status({ details, copyFrom: 'nowhere' })).toBe(400);
    expect((await call('POST', 'admin/branches', { details, copyFrom: 'ktm-thamel' })).status).toBe(
      401,
    );
  });

  it('removes a branch, never one with orders to settle, and never the last', async () => {
    const remove = (id: string) => call('DELETE', `admin/branches/${id}`, undefined, admin);
    // Udyog Vihar has bills open today (the drawn history).
    const inUse = await remove('blr-indiranagar');
    expect(inUse.status).toBe(409);
    expect((inUse.body as ApiErrorBody).error).toBe('branch_in_use');

    expect((await remove('ktm-thamel')).status).toBe(204);
    expect((await adminBranches()).map((b) => b.id)).toEqual(['blr-indiranagar']);
    expect((await guestBranches()).map((b) => b.id)).toEqual(['blr-indiranagar']);
    expect((await call('GET', 'admin/branches/ktm-thamel/settings', undefined, admin)).status).toBe(
      403,
    );

    const last = await remove('blr-indiranagar');
    expect(last.status).toBe(409);
    expect((last.body as ApiErrorBody).error).toBe('last_branch');

    // A new branch never takes a removed one's id.
    const res = await add({
      details: { ...details, city: 'Kathmandu', shortName: 'Thamel', phone: '+919811122233' },
      copyFrom: 'blr-indiranagar',
    });
    expect((res.body as AdminBranch).id).toBe('kathmandu-thamel');
  });
});

describe('help page (mock)', () => {
  it('saves the Wi-Fi, links and questions; guests see the links and questions, never the password', async () => {
    const res = await save({
      help: {
        wifiName: 'Olive Guest',
        wifiPassword: 'pasta2026',
        social: { instagram: 'instagram.com/olive', youtube: '' },
        faqs: [
          { question: 'Is there parking?', answer: 'Yes, behind the building.' },
          { question: '', answer: '' },
        ],
      },
    });
    expect(res.status).toBe(200);
    expect((await settings()).settings.help).toEqual({
      wifiName: 'Olive Guest',
      wifiPassword: 'pasta2026',
      social: { instagram: 'https://instagram.com/olive' },
      faqs: [{ question: 'Is there parking?', answer: 'Yes, behind the building.' }],
    });
    const branch = await guestBranch();
    expect(branch.help?.social).toEqual({ instagram: 'https://instagram.com/olive' });
    expect(JSON.stringify(branch)).not.toContain('pasta2026');

    // A seated guest gets the Wi-Fi from their session.
    const session = (
      await call('POST', 'sessions', { branchId: 'blr-indiranagar', mode: 'dineIn', table: 5 })
    ).body as GuestSession;
    expect((await call('GET', `sessions/${session.id}/wifi`)).body).toEqual({
      wifi: { name: 'Olive Guest', password: 'pasta2026' },
    });
  });

  it('refuses a link to another site', async () => {
    const res = await save({
      help: { wifiName: '', wifiPassword: '', social: { x: 'https://example.com/x' }, faqs: [] },
    });
    expect(res.status).toBe(400);
  });
});
