import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsFor, type SettingsSectionId } from '@/lib/adminSettings';
import { findableSettings, type FindableId } from '@/lib/findSettings';
import { findPages } from '@/lib/staffSearch';
import type { StaffPermission } from '@/types/admin';
import { readApiJson } from '../apiState';

/*
 * Find a setting: every page of Settings can be found, by the words staff use for it, and only
 * by those who may open it.
 */

type Words = Record<FindableId, { name: string; words: string }>;
const words = readApiJson<{ adminSettings: { find: { items: Words } } }>('content/common')
  .adminSettings.find.items;

const everything = () => true;
const settingsOf = (
  can: (...needs: StaffPermission[]) => boolean = everything,
  { off = [] as string[], platform = true, has = everything as (f: string) => boolean } = {},
) => findableSettings(can, (id) => off.includes(id), platform, has);
const only =
  (...held: StaffPermission[]) =>
  (...needs: StaffPermission[]) =>
    needs.some((p) => held.includes(p));

beforeEach(() => vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', 'http://api.test/v1'));
afterEach(() => vi.unstubAllEnvs());

describe('what can be found', () => {
  it('is every page, and the settings kept on the pages they are about', () => {
    const all = settingsOf();
    const found = new Set(all.map((s) => s.href.split('?')[0]));
    for (const page of settingsFor(everything, true).flatMap((s) => s.pages)) {
      expect(found, page.id satisfies SettingsSectionId).toContain(page.href);
    }
    expect(all.filter((s) => 'nav' in s).map((s) => s.id)).toEqual([
      'bookingRules',
      'tableQrs',
      'cashDifference',
      'purchaseRules',
      'shiftTypes',
    ]);
    // Each has its words, and an address of its own.
    expect(new Set(all.map((s) => s.href)).size).toBe(all.length);
    expect(Object.keys(words).sort()).toEqual(all.map((s) => s.id).sort());
  });

  it('follows what the person may do, and the package', () => {
    expect(settingsOf(only('orders.view'))).toEqual([]);
    expect(settingsOf(only('tables.manage')).map((s) => s.id)).toEqual(['floorPlan']);
    const manager = settingsOf(only('branch.settings.manage')).map((s) => s.id);
    expect(manager).toContain('serviceCharge');
    expect(manager).not.toEqual(expect.arrayContaining(['staff', 'legal', 'plan']));
    const small = settingsOf(everything, { off: ['purchasing'], has: (f) => f !== 'delivery' });
    expect(small.map((s) => s.id)).not.toContain('purchaseRules');
    expect(small.map((s) => s.id)).not.toContain('delivery');
  });

  it('leaves out what only the server keeps, without one', () => {
    vi.stubEnv('NEXT_PUBLIC_BACKEND_URL', '');
    const demo = settingsOf().map((s) => s.id);
    expect(demo).not.toEqual(expect.arrayContaining(['bookingRules', 'legal', 'stations']));
    expect(demo).toContain('wifi');
  });
});

describe('what staff type', () => {
  const find = (typed: string) => {
    const all = settingsOf().map((s) => ({
      id: s.id,
      href: s.href,
      name: words[s.id].name,
      about: words[s.id].words,
    }));
    return findPages(all, typed, all.length).map((s) => s.id);
  };

  it.each([
    ['wifi', 'wifi'],
    ['Wi-Fi', 'wifi'],
    ['service charge', 'serviceCharge'],
    ['vat', 'tax'],
    ['PAN', 'tax'],
    ['gst', 'tax'],
    ['vat rate', 'taxRate'],
    ['last order', 'lastOrder'],
    ['holiday', 'specialDates'],
    ['Dashain', 'specialDates'],
    ['esewa', 'payments'],
    ['payment methods', 'payments'],
    ['qr code', 'paymentQrs'],
    ['table qr', 'tableQrs'],
    ['add table', 'floorPlan'],
    ['add staff', 'staff'],
    ['reset password', 'staff'],
    ['no-show', 'bookingRules'],
    ['discount limit', 'roles'],
    ['invoice number', 'invoices'],
    ['round off', 'billRules'],
    ['currency', 'region'],
    ['nepali dates', 'region'],
    ['logo', 'photo'],
    ['delivery fee', 'delivery'],
    ['happy hour', 'offers'],
    ['coupon', 'promoCodes'],
    ['cancel order', 'guestChanges'],
    ['privacy', 'legal'],
    ['upgrade', 'plan'],
  ] as [string, FindableId][])('“%s” finds it first', (typed, id) => {
    expect(find(typed)[0]).toBe(id);
  });

  it('finds nothing for a guest’s name', () => {
    for (const name of ['Ram', 'Sita', 'Hari', 'Maya']) expect(find(name)).toEqual([]);
  });
});
