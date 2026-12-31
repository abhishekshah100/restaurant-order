import { createClock } from '@/lib/clock';
import { isDayKey, shiftDay } from '@/lib/dayRange';
import { mobileError } from '@/lib/phone';
import {
  DEFAULT_MINUTES,
  DURATIONS,
  MAX_DAYS_AHEAD,
  MAX_NAME,
  MAX_NOTE,
  MAX_PARTY,
  MAX_TABLES,
  bookingTables,
  RESERVATION_RANGE_DAYS,
  canMarkNoShow,
  canRestore,
  canSeat,
  canSeatLate,
  clashWith,
  tablesHeld,
} from '@/lib/reservations';
import type { Reservation, ReservationStatus } from '@/types/admin';
import type { Branch } from '@/types/branch';
import type { ReservationsResponse } from '../../contracts';
import { fail, objectBody, ok, type Handler, type MockContext } from '../context';
import { isDemoFloorOn } from '../demoFloor';
import { demoReservations } from '../demoReservations';
import { assertTableInService } from '../tableService';
import { adminBranch, signedInAccount } from './adminSessions';

/*
 * Bookings: the list from today on (GET /admin/branches/:branchId/reservations), a new one
 * (POST), a change (PATCH …/:id) and a change of status (PATCH …/:id/status). The floor plan
 * reads them too (handlers/adminTables).
 */

const MINUTE = 60_000;
/** A booking a few minutes in the past is still taken (the party is at the door). */
const PAST_GRACE_MINUTES = 15;

/** The branch's bookings; under `npm run dev`, a branch with none yet starts with samples. */
export function branchReservations(ctx: MockContext, branch: Branch): Reservation[] {
  const all = ctx.db.reservations.read();
  const own = all[branch.id];
  if (own) return own;
  if (!isDemoFloorOn()) return [];
  const seeded = demoReservations(branch, ctx.now());
  ctx.db.reservations.write({ ...all, [branch.id]: seeded });
  return seeded;
}

function saveReservations(ctx: MockContext, branch: Branch, list: Reservation[]) {
  ctx.db.reservations.write({ ...ctx.db.reservations.read(), [branch.id]: list });
}

/** The next booking number at the branch: R1001, R1002… never reused. */
function nextId(list: readonly Reservation[]) {
  const highest = Math.max(1000, ...list.map((r) => Number(r.id.slice(1)) || 0));
  return `R${highest + 1}`;
}

/** The booking in the path, or 404. */
function findReservation(list: readonly Reservation[], id: string | undefined) {
  const found = list.find((r) => r.id === id);
  if (!found) fail(404, 'not_found');
  return found;
}

/** Its party has left a table staff last freed then: they had sat down before. */
export const hasLeft = (r: Reservation, freedAt: string | undefined) =>
  r.status === 'seated' &&
  r.seatedAt !== undefined &&
  freedAt !== undefined &&
  freedAt >= r.seatedAt;

/** As the server's list: a seated party's tables, less those freed since it sat down (`here`). */
function withHere(ctx: MockContext, branch: Branch, list: readonly Reservation[]): Reservation[] {
  const freed = ctx.db.tablesFreed.read();
  return list.map((r) =>
    r.status === 'seated'
      ? { ...r, here: bookingTables(r).filter((n) => !hasLeft(r, freed[`${branch.id}:${n}`])) }
      : r,
  );
}

/** 409 table_taken when another booking holds any of the tables then, naming which. */
function assertFree(
  ctx: MockContext,
  branch: Branch,
  list: readonly Reservation[],
  booking: Reservation,
) {
  const tables = bookingTables(booking);
  const clash = clashWith(withHere(ctx, branch, list), { ...booking, tables }, booking.id);
  if (clash) {
    fail(409, 'table_taken', {
      table: tablesHeld(clash).find((t) => tables.includes(t)),
      reservation: { id: clash.id, guestName: clash.guestName, at: clash.at },
    });
  }
}

const isText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max;

/**
 * A booking's details from the body, checked (400 invalid_request): its tables the branch's
 * (404 not_found) and in service, in one area and seating the party between them.
 */
async function bookingFields(ctx: MockContext, branch: Branch, body: unknown, existingAt?: string) {
  const raw = objectBody(body);
  const now = ctx.now();
  const at = typeof raw.at === 'string' ? Date.parse(raw.at) : NaN;
  const minutes = raw.minutes ?? DEFAULT_MINUTES;
  // `tables`, or one `table` from older clients.
  const tables: unknown[] = Array.isArray(raw.tables) ? raw.tables : [raw.table];
  const valid =
    tables.length >= 1 &&
    tables.length <= MAX_TABLES &&
    tables.every((t) => Number.isInteger(t) && Number(t) >= 1) &&
    new Set(tables).size === tables.length &&
    isText(raw.guestName, MAX_NAME) &&
    (raw.phone === undefined ||
      (typeof raw.phone === 'string' && mobileError(raw.phone, branch.mobile) === null)) &&
    Number.isInteger(raw.partySize) &&
    Number(raw.partySize) >= 1 &&
    Number(raw.partySize) <= MAX_PARTY &&
    (at >= now - PAST_GRACE_MINUTES * MINUTE ||
      (existingAt !== undefined && at === Date.parse(existingAt))) &&
    at <= now + MAX_DAYS_AHEAD * 24 * 60 * MINUTE &&
    DURATIONS.some((d) => d === minutes) &&
    (raw.note === undefined || (typeof raw.note === 'string' && raw.note.length <= MAX_NOTE));
  if (!valid) fail(400, 'invalid_request');
  const numbers = tables.map(Number);
  const layout = await ctx.seed.floors(branch.id);
  const found = numbers.map((n) => {
    const floor = layout.floors.find((f) => f.tables.some((t) => t.number === n));
    const table = floor?.tables.find((t) => t.number === n);
    if (!floor || !table) return fail(404, 'not_found');
    return { floor: floor.id, seats: table.seats };
  });
  for (const n of numbers) await assertTableInService(ctx, branch.id, n);
  const seats = found.reduce((sum, t) => sum + t.seats, 0);
  if (new Set(found.map((t) => t.floor)).size > 1 || seats < Number(raw.partySize)) {
    fail(400, 'invalid_request');
  }
  const note = typeof raw.note === 'string' ? raw.note.trim() : '';
  return {
    table: numbers[0]!,
    tables: numbers,
    guestName: String(raw.guestName).trim(),
    ...(typeof raw.phone === 'string' ? { phone: raw.phone } : {}),
    partySize: Number(raw.partySize),
    at: new Date(at).toISOString(),
    minutes: Number(minutes),
    ...(note ? { note } : {}),
  };
}

/* ---------- Handlers ---------- */

/** GET /admin/branches/:branchId/reservations */
export const listReservations: Handler = async (ctx, { params, query, headers }) => {
  const branch = await adminBranch(ctx, headers, params.branchId);
  const now = new Date(ctx.now());
  const clock = createClock(branch);
  const startOfToday = Date.parse(clock.localTimestamp(0, '00:00', now));
  // With ?from=&to=, the bookings due on those days (the history), as the server checks them.
  const asked = query.from !== undefined || query.to !== undefined;
  const to = query.to ?? query.from ?? '';
  const from = query.from ?? to;
  if (asked) {
    const wrong = !isDayKey(from) || !isDayKey(to) || from > to;
    if (wrong || from < shiftDay(to, -(RESERVATION_RANGE_DAYS - 1))) {
      fail(400, 'invalid_request');
    }
  }
  const all = branchReservations(ctx, branch);
  const response: ReservationsResponse = {
    reservations: (asked ? all : withHere(ctx, branch, all))
      .filter((r) =>
        asked
          ? clock.dayKey(r.at) >= from && clock.dayKey(r.at) <= to
          : Date.parse(r.at) >= startOfToday,
      )
      .sort((a, b) => a.at.localeCompare(b.at)),
    generatedAt: now.toISOString(),
  };
  return ok(response);
};

/** POST /admin/branches/:branchId/reservations */
export const createReservation: Handler = async (ctx, { params, body, headers }) => {
  const branch = await adminBranch(ctx, headers, params.branchId);
  const { name } = signedInAccount(ctx, headers);
  const fields = await bookingFields(ctx, branch, body);
  const list = branchReservations(ctx, branch);
  const booking: Reservation = {
    id: nextId(list),
    ...fields,
    status: 'booked',
    createdAt: new Date(ctx.now()).toISOString(),
    createdBy: name,
  };
  assertFree(ctx, branch, list, booking);
  saveReservations(ctx, branch, [...list, booking]);
  return ok(booking, 201);
};

/** PATCH /admin/branches/:branchId/reservations/:id */
export const updateReservation: Handler = async (ctx, { params, body, headers }) => {
  const branch = await adminBranch(ctx, headers, params.branchId);
  const list = branchReservations(ctx, branch);
  const current = findReservation(list, params.id);
  const fields = await bookingFields(ctx, branch, body, current.at);
  if (current.status !== 'booked') fail(409, 'reservation_closed');
  // A field left out of the body is cleared (the form sends the booking whole).
  const { phone: _phone, note: _note, ...kept } = current;
  const booking: Reservation = { ...kept, ...fields };
  assertFree(ctx, branch, list, booking);
  saveReservations(
    ctx,
    branch,
    list.map((r) => (r.id === booking.id ? booking : r)),
  );
  return ok(booking);
};

/** Whether a booking can go from where it is to `next` now. */
function canMove(current: Reservation, next: ReservationStatus, now: number) {
  if (next === 'seated') return canSeat(current, now) || canSeatLate(current, now);
  if (next === 'noShow') return canMarkNoShow(current, now);
  if (next === 'cancelled') return current.status === 'booked';
  return current.status === 'cancelled' || current.status === 'noShow';
}

const STATUSES: readonly ReservationStatus[] = ['booked', 'seated', 'cancelled', 'noShow'];

/** PATCH /admin/branches/:branchId/reservations/:id/status */
export const setReservationStatus: Handler = async (ctx, { params, body, headers }) => {
  const branch = await adminBranch(ctx, headers, params.branchId);
  const { name } = signedInAccount(ctx, headers);
  const next = STATUSES.find((s) => s === objectBody(body).status);
  if (!next) return fail(400, 'invalid_request');
  const list = branchReservations(ctx, branch);
  const current = findReservation(list, params.id);
  const now = ctx.now();
  if (!canMove(current, next, now)) fail(409, 'reservation_closed');
  // As the server: a past booking isn't restored (400, field at); a late party is seated only
  // while its tables are still free (ADR-113).
  if (next === 'booked' && !canRestore(current, now)) fail(400, 'invalid_request', { field: 'at' });
  const at = new Date(now).toISOString();
  const { seatedAt: _seatedAt, ...rest } = current;
  const booking: Reservation = {
    ...rest,
    status: next,
    ...(next === 'seated' ? { seatedAt: at } : {}),
    updatedAt: at,
    updatedBy: name,
  };
  if (next === 'booked' || current.status === 'noShow') assertFree(ctx, branch, list, booking);
  saveReservations(
    ctx,
    branch,
    list.map((r) => (r.id === booking.id ? booking : r)),
  );
  return ok(booking);
};
