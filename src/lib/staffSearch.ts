import type { AdminFloor, StaffPermission } from '@/types/admin';
import type { FoundBooking } from '@/api/contracts';
import { ADMIN_LINKS, reservationHistoryPath, reservationsPath } from './adminNav';

/*
 * Staff's one search box (API ADR-131). Tables, dishes and pages are found here, from what the app
 * already has; orders and bookings come from the server. What each person finds follows the
 * pages they may open.
 */

/** Shown of each kind. */
export const SEARCH_SHOWN = 5;
/** The server is asked from this many characters (a table is found from one). */
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 80;

/** Who the server finds orders and bookings for (its search routes check the same). */
export const ORDER_FINDERS: readonly StaffPermission[] = [
  'orders.view',
  'payments.collect',
  'reports.view',
];
export const INVOICE_FINDERS: readonly StaffPermission[] = ['payments.collect', 'reports.view'];
export const BOOKING_FINDERS: readonly StaffPermission[] = ['reservations.manage'];

/** Lower case, accents and extra spaces out: "Crème  Brûlée" is found by "creme brulee". */
export const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * How well a name answers what was typed: 0 it starts with it, 1 one of its words does, 2 it's
 * somewhere inside; undefined not at all.
 */
function rank(name: string, typed: string): number | undefined {
  const at = plain(name).indexOf(typed);
  if (at < 0) return undefined;
  if (at === 0) return 0;
  return plain(name).includes(` ${typed}`) ? 1 : 2;
}

/** The best answers first, equals in the order they came. */
function best<T>(
  items: readonly T[],
  rankOf: (item: T) => number | undefined,
  shown = SEARCH_SHOWN,
): T[] {
  return items
    .flatMap((item) => {
      const r = rankOf(item);
      return r === undefined ? [] : [{ item, r }];
    })
    .sort((a, b) => a.r - b.r)
    .slice(0, shown)
    .map(({ item }) => item);
}

export interface TableFound {
  number: number;
  seats: number;
  floor: string;
}

/**
 * Tables by their number ("12", "table 12"): exactly that one first, then those starting with it.
 * `word`: how the app says table, as staff may type it before the number.
 */
export function findTables(
  floors: readonly Pick<AdminFloor, 'name' | 'tables'>[],
  query: string,
  word: string,
): TableFound[] {
  const typed = plain(query);
  const before = plain(word);
  const number = /^\d{1,4}$/.exec(
    typed.startsWith(before) ? typed.slice(before.length).trim() : typed,
  )?.[0];
  if (!number) return [];
  const tables = floors.flatMap((floor) =>
    floor.tables.map((t) => ({ number: t.table, seats: t.seats, floor: floor.name })),
  );
  return best(
    tables.sort((a, b) => a.number - b.number),
    (t) => (String(t.number) === number ? 0 : String(t.number).startsWith(number) ? 1 : undefined),
  );
}

/** Dishes by their name. */
export function findDishes<T extends { name: string }>(dishes: readonly T[], query: string): T[] {
  const typed = plain(query);
  return typed.length < SEARCH_MIN ? [] : best(dishes, (d) => rank(d.name, typed));
}

export interface PageFound {
  href: string;
  name: string;
  /** What it's about: searched too, after the names ("Wi-Fi" finds Help page). */
  about?: string;
}

/**
 * Pages, reports and settings by their name, then by what they're about, then by every word typed
 * being in either ("number vat"); one per address. What a page is about counts from the start of
 * its words: a guest called Ram isn't in "instagram".
 */
export function findPages<T extends PageFound>(
  pages: readonly T[],
  query: string,
  shown?: number,
): T[] {
  const typed = plain(query);
  if (typed.length < SEARCH_MIN) return [];
  const words = typed.split(' ');
  const starts = (text: string, word: string) => (rank(text, word) ?? 2) < 2;
  const seen = new Set<string>();
  const once = pages.filter((p) => !seen.has(p.href) && seen.add(p.href));
  const rankOf = (p: T) => {
    const byName = rank(p.name, typed);
    if (byName !== undefined) return byName;
    if (p.about && typed.length > 2 && starts(p.about, typed)) return 3;
    const all = `${p.name} ${p.about ?? ''}`;
    const everyWord = words.length > 1 && words.every((w) => w.length > 2 && starts(all, w));
    return everyWord ? 4 : undefined;
  };
  return best(once, rankOf, shown);
}

/** The Menu page searched for a dish (?dish=). */
export const dishPath = (name: string) => `${ADMIN_LINKS.menu}?dish=${encodeURIComponent(name)}`;

/** A booking open on its day: Reservations from today on, its History before. */
export function bookingPath(booking: Pick<FoundBooking, 'id'>, day: string, today: string) {
  const page = day < today ? reservationHistoryPath({ from: day, to: day }) : reservationsPath(day);
  return `${page}&booking=${encodeURIComponent(booking.id)}`;
}
