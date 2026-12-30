import { describe, expect, it } from 'vitest';
import type { AdminFloor } from '@/types/admin';
import {
  SEARCH_SHOWN,
  bookingPath,
  dishPath,
  findDishes,
  findPages,
  findTables,
  plain,
} from '@/lib/staffSearch';

/* What the search box finds on the device: tables, dishes and pages (API ADR-131). */

const floors = [
  { name: 'Ground', tables: [21, 2, 12, 1].map((table) => ({ table, seats: 4 })) },
  { name: 'Terrace', tables: [120, 200].map((table) => ({ table, seats: 2 })) },
] as unknown as AdminFloor[];
const numbers = (q: string) => findTables(floors, q, 'Table').map((t) => t.number);

describe('tables', () => {
  it('has the exact number first, then those starting with it', () => {
    expect(numbers('12')).toEqual([12, 120]);
    expect(numbers('2')).toEqual([2, 21, 200]);
    expect(findTables(floors, '120', 'Table')).toEqual([
      { number: 120, seats: 2, floor: 'Terrace' },
    ]);
  });

  it('understands the word before it, and nothing else', () => {
    expect(numbers('table 12')).toEqual([12, 120]);
    expect(numbers('Table12')).toEqual([12, 120]);
    for (const q of ['', 'table', '99', '9841234567', 'sita 12', '1-2'])
      expect(numbers(q)).toEqual([]);
  });
});

describe('dishes', () => {
  const dishes = ['Jhol Momo', 'Crème Brûlée', 'Momo Platter', 'Palak Paneer', 'Omomoto'].map(
    (name) => ({ name }),
  );
  const names = (q: string) => findDishes(dishes, q).map((d) => d.name);

  it('has names starting with it first, then a word of the name, then inside', () => {
    expect(names('MOMO')).toEqual(['Momo Platter', 'Jhol Momo', 'Omomoto']);
    expect(names('creme  brulee')).toEqual(['Crème Brûlée']);
    expect(names('m')).toEqual([]);
  });

  it('shows five at most', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ name: `Momo ${i}` }));
    expect(findDishes(many, 'momo')).toHaveLength(SEARCH_SHOWN);
  });

  it('finds names in Nepali', () => {
    expect(findDishes([{ name: 'कुखुराको मःम' }], 'मःम')).toHaveLength(1);
    expect(plain('  मःम  ')).toBe('मःम');
  });
});

describe('pages', () => {
  const pages = [
    { href: '/help/', name: 'Help page', about: 'Wi-Fi and social links' },
    { href: '/hours/', name: 'Opening hours', about: 'Each day' },
    { href: '/sales/', name: 'Sales', about: 'What was sold' },
    { href: '/sales/', name: 'Sales', about: 'The same page again' },
    { href: '/links/', name: 'Links' },
  ];
  const names = (q: string) => findPages(pages, q).map((p) => p.name);

  it('has names before what a page is about, each address once', () => {
    expect(names('links')).toEqual(['Links', 'Help page']);
    expect(names('wi-fi')).toEqual(['Help page']);
    expect(names('hours')).toEqual(['Opening hours']);
    expect(names('sales')).toEqual(['Sales']);
  });

  it('needs three characters to look at what a page is about', () => {
    expect(names('wi')).toEqual([]);
  });

  it('looks at the start of its words only: Ram is a guest, not Instagram', () => {
    const social = [{ href: '/social/', name: 'Social links', about: 'instagram, facebook' }];
    expect(findPages(social, 'ram')).toEqual([]);
    expect(findPages(social, 'insta')).toHaveLength(1);
  });

  it('finds words typed in any order, each of three characters or more', () => {
    expect(names('links social')).toEqual(['Help page']);
    expect(names('hours day')).toEqual(['Opening hours']);
    expect(names('hours of day')).toEqual([]);
    expect(names('links hours')).toEqual([]);
  });

  it('shows five at most, or as many as asked', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ href: `/${i}/`, name: `Tax ${i}` }));
    expect(findPages(many, 'tax')).toHaveLength(SEARCH_SHOWN);
    expect(findPages(many, 'tax', many.length)).toHaveLength(9);
  });
});

describe('where an answer opens', () => {
  it('opens a booking on its day: Reservations from today, its History before', () => {
    const b = { id: 'R1004' };
    expect(bookingPath(b, '2027-01-05', '2027-01-05')).toBe(
      '/admin/dashboard/reservations/?day=2027-01-05&booking=R1004',
    );
    expect(bookingPath(b, '2027-01-04', '2027-01-05')).toBe(
      '/admin/dashboard/reservations/history/?from=2027-01-04&to=2027-01-04&booking=R1004',
    );
  });

  it('searches the Menu page for a dish', () => {
    expect(dishPath('Fish & Chips')).toBe('/admin/dashboard/menu/?dish=Fish%20%26%20Chips');
  });
});
