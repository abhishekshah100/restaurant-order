import { describe, expect, it } from 'vitest';
import { reservationsPath } from '@/lib/adminNav';
import { createClock } from '@/lib/clock';
import {
  addDays,
  addMonths,
  bookingDays,
  bookingRange,
  byDay,
  filterHistory,
  historyCounts,
  historySummary,
  isUnmarked,
  canMarkNoShow,
  canRestore,
  canSeat,
  canSeatLate,
  canSeatNow,
  clashWith,
  dayOffset,
  dayParts,
  monthName,
  monthWeeks,
  filterReservations,
  guestCount,
  isDue,
  reservationCounts,
  reservationErrors,
  reservationForm,
  reservationInput,
  reservationState,
  sameTimeIn,
  suggestTables,
  tableChoices,
  tablesHeld,
  timesByHour,
  timeSlots,
} from '@/lib/reservations';
import type { AdminFloor, Reservation } from '@/types/admin';
import type { Branch } from '@/types/branch';
import { testBranches } from '../apiState';

/*
 * Reservations' shared rules: when a booking holds its table, is due, late, can be seated or
 * marked a no-show; the Reservations page's filters, counts, days and times; the booking form's
 * checks and request; the table picker's clashes and best fit.
 */

const branch = testBranches().find((b) => b.id === 'blr-indiranagar') as Branch;
const clock = createClock(branch);
const MIN = 60_000;
const NOW = Date.parse('2026-10-15T13:00:00Z'); // 6:30 PM in Bengaluru

const reservation = (fields: Partial<Reservation> = {}): Reservation => ({
  id: 'R1001',
  table: 6,
  guestName: 'Rahul Mehta',
  phone: '9876501234',
  partySize: 4,
  at: '2026-10-15T13:30:00.000Z', // 7:00 PM
  minutes: 90,
  status: 'booked',
  createdAt: '2026-10-14T10:00:00.000Z',
  createdBy: 'Abhishek',
  ...fields,
});

describe('reservation rules', () => {
  it('finds the booking holding a table then (booked or seated, overlapping)', () => {
    const list = [
      reservation(),
      reservation({ id: 'R1002', table: 7, status: 'cancelled' }),
      reservation({ id: 'R1003', table: 8, status: 'seated' }),
    ];
    const at = (iso: string, table = 6) =>
      clashWith(list, { tables: [table], at: iso, minutes: 60 })?.id;
    expect(at('2026-10-15T14:30:00.000Z')).toBe('R1001'); // 8:00, inside 7:00–8:30
    expect(at('2026-10-15T12:45:00.000Z')).toBe('R1001'); // 6:15–7:15 runs into it
    expect(at('2026-10-15T15:00:00.000Z')).toBeUndefined(); // 8:30, back to back
    expect(at('2026-10-15T12:30:00.000Z')).toBeUndefined(); // 6:00–7:00, ends as it starts
    expect(at('2026-10-15T13:30:00.000Z', 7)).toBeUndefined(); // cancelled
    expect(at('2026-10-15T13:30:00.000Z', 8)).toBe('R1003'); // seated
    // The booking itself, being changed, doesn't clash with itself.
    expect(clashWith(list, { ...reservation(), tables: [6] }, 'R1001')).toBeUndefined();
    // A party on tables 6 and 9 clashes on either; asking for 9 finds it.
    const party = [reservation({ id: 'R1004', table: 6, tables: [6, 9] })];
    expect(clashWith(party, { tables: [9], at: reservation().at, minutes: 60 })?.id).toBe('R1004');
    expect(clashWith(party, { tables: [5, 7], at: reservation().at, minutes: 60 })).toBeUndefined();
  });

  it('holds only the tables a seated party still sits at (ADR-128)', () => {
    const party = (fields: Partial<Reservation>) =>
      reservation({ status: 'seated', table: 6, tables: [6, 9], ...fields });
    const taken = (r: Reservation, table: number) =>
      clashWith([r], { tables: [table], at: r.at, minutes: 60 }) !== undefined;
    // Table 6 freed, still at 9.
    expect(tablesHeld(party({ here: [9] }))).toEqual([9]);
    expect(taken(party({ here: [9] }), 6)).toBe(false);
    expect(taken(party({ here: [9] }), 9)).toBe(true);
    // Both freed: gone.
    expect(taken(party({ here: [] }), 6)).toBe(false);
    expect(taken(party({ here: [] }), 9)).toBe(false);
    // Not said (a booking still to come, or a server before it): all its tables.
    expect(tablesHeld(party({}))).toEqual([6, 9]);
    expect(tablesHeld(reservation())).toEqual([6]);
    expect(taken(party({}), 6)).toBe(true);
  });

  it('is due from an hour before until half an hour after; seated from an hour before', () => {
    const r = reservation();
    const at = Date.parse(r.at);
    expect(isDue(r, at - 61 * MIN)).toBe(false);
    expect(isDue(r, at - 60 * MIN)).toBe(true);
    expect(isDue(r, at + 30 * MIN)).toBe(true);
    expect(isDue(r, at + 31 * MIN)).toBe(false);
    expect(isDue(reservation({ status: 'seated' }), at)).toBe(false);
    expect(canSeat(r, at - 61 * MIN)).toBe(false);
    expect(canSeat(r, at - 60 * MIN)).toBe(true);
    expect(canSeat(r, at + 120 * MIN)).toBe(true);
    expect(canMarkNoShow(r, at - MIN)).toBe(false);
    expect(canMarkNoShow(r, at)).toBe(true);
  });

  it('seats a no-show that came late until its time ends; restores only before it (ADR-113)', () => {
    const r = reservation({ status: 'noShow' });
    const at = Date.parse(r.at);
    const end = at + r.minutes * MIN;
    expect(canSeatLate(r, end - MIN)).toBe(true);
    expect(canSeatLate(r, end)).toBe(false);
    expect(canSeatLate(reservation({ status: 'cancelled' }), at)).toBe(false);
    expect(canSeatLate(reservation(), at)).toBe(false);
    expect(canRestore(r, at)).toBe(true);
    expect(canRestore(r, at + MIN)).toBe(false);
    expect(canRestore(reservation({ status: 'cancelled' }), at - MIN)).toBe(true);
    expect(canRestore(reservation({ status: 'seated' }), at - MIN)).toBe(false);
  });

  it('offers Seat in the lists while the party can sit, a late no-show too', () => {
    const at = Date.parse(reservation().at);
    const end = at + 90 * MIN;
    expect(canSeatNow(reservation(), at - 61 * MIN)).toBe(false);
    expect(canSeatNow(reservation(), at - 60 * MIN)).toBe(true);
    // Its time over and nobody marked it: only the booking's popup can.
    expect(canSeatNow(reservation(), end)).toBe(false);
    expect(canSeatNow(reservation({ status: 'noShow' }), end - MIN)).toBe(true);
    expect(canSeatNow(reservation({ status: 'noShow' }), end)).toBe(false);
    expect(canSeatNow(reservation({ status: 'cancelled' }), at)).toBe(false);
    expect(canSeatNow(reservation({ status: 'seated' }), at)).toBe(false);
  });

  it('reads as upcoming, arriving soon, late, then its status', () => {
    const r = reservation();
    const at = Date.parse(r.at);
    expect(reservationState(r, at - 90 * MIN)).toBe('upcoming');
    expect(reservationState(r, at - 30 * MIN)).toBe('arriving');
    expect(reservationState(r, at + 30 * 1000)).toBe('arriving');
    expect(reservationState(r, at + 12 * MIN)).toBe('late');
    expect(reservationState(reservation({ status: 'noShow' }), at)).toBe('noShow');
  });
});

describe('the Reservations page', () => {
  const day = [
    reservation(),
    reservation({
      id: 'R1002',
      table: 2,
      guestName: 'Isha Verma',
      phone: undefined,
      at: '2026-10-15T12:30:00.000Z',
      partySize: 2,
      status: 'seated',
    }),
    reservation({ id: 'R1003', table: 12, guestName: 'Dev Patel', status: 'cancelled' }),
    reservation({
      id: 'R1004',
      table: 14,
      guestName: 'Meera Shah',
      status: 'noShow',
      partySize: 3,
    }),
  ];

  const OVER = Date.parse(reservation().at) + 90 * MIN;
  const ids = (filter: Parameters<typeof filterReservations>[1], query: string, now = OVER) =>
    filterReservations(day, filter, query, now).map((r) => r.id);

  it('counts each filter and the guests expected (booked and seated)', () => {
    expect(reservationCounts(day, OVER)).toEqual({ upcoming: 1, seated: 1, closed: 2, all: 4 });
    expect(guestCount(day)).toBe(6);
  });

  it('filters and searches by name, mobile, booking or table, by time', () => {
    expect(ids('all', '')).toEqual(['R1002', 'R1001', 'R1003', 'R1004']);
    expect(ids('closed', '')).toEqual(['R1003', 'R1004']);
    expect(ids('all', 'isha')).toEqual(['R1002']);
    expect(ids('all', '98765 01')).toContain('R1001');
    expect(ids('all', 'r1003')).toEqual(['R1003']);
    expect(ids('all', '12')).toEqual(['R1003']);
  });

  it('keeps a no-show among the upcoming while its booked time runs: they may yet come', () => {
    const late = OVER - 45 * MIN;
    expect(ids('upcoming', '', late)).toEqual(['R1001', 'R1004']);
    expect(ids('closed', '', late)).toEqual(['R1003', 'R1004']);
    expect(reservationCounts(day, late).upcoming).toBe(2);
    expect(ids('upcoming', '')).toEqual(['R1001']);
  });

  it('offers today and tomorrow in the branch calendar, a calendar to 60 days ahead, and the day in the address', () => {
    const late = new Date('2026-10-15T19:00:00Z'); // 12:30 AM on the 16th in Bengaluru
    const days = bookingDays(clock, late);
    expect(days).toEqual([
      { key: '2026-10-16', offset: 0 },
      { key: '2026-10-17', offset: 1 },
    ]);
    expect(bookingRange(clock, late)).toEqual({ min: '2026-10-16', max: '2026-12-15' });
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthName('2026-10')).toBe('October 2026');
    // October 2026 starts on a Thursday and has 31 days: five weeks, Sunday first.
    const weeks = monthWeeks('2026-10');
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, null, null, null, '2026-10-01', '2026-10-02', '2026-10-03']);
    expect(weeks[4]).toEqual([
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
    ]);
    expect(monthWeeks('2027-02').flat().filter(Boolean)).toHaveLength(28);
    expect(dayOffset(clock, late, '2026-10-18')).toBe(2);
    expect(dayParts('2026-10-17')).toEqual({ weekday: 'Sat', day: '17', month: 'Oct' });
    expect(reservationsPath()).toBe('/admin/dashboard/reservations/');
    expect(reservationsPath('2026-10-17')).toBe('/admin/dashboard/reservations/?day=2026-10-17');
  });

  it('offers times every 15 minutes while open, until an hour before closing; today from now', () => {
    // Friday's hours (the day booked), from the week.
    const [friday] = branch.schedule.days.fri;
    const tomorrow = timeSlots(branch, 1, new Date(NOW));
    expect(clock.time(tomorrow[0]!)).toBe(
      clock.time(clock.localTimestamp(-1, friday!.opens, new Date(NOW))),
    );
    expect(tomorrow.every((s) => clock.dayKey(s) === '2026-10-16')).toBe(true);
    expect(Date.parse(tomorrow[1]!) - Date.parse(tomorrow[0]!)).toBe(15 * MIN);
    const today = timeSlots(branch, 0, new Date(NOW));
    expect(clock.time(today[0]!)).toBe('6:30 PM');
    const closes = Date.parse(
      clock.localTimestamp(0, branch.schedule.days.thu[0]!.closes, new Date(NOW)),
    );
    expect(Date.parse(today.at(-1) ?? '')).toBe(closes - 60 * MIN);
  });

  it('puts the times under their hours, past midnight last, and finds the same time on another day', () => {
    const slots = [
      '2026-10-15T23:45:00+05:30',
      '2026-10-16T00:00:00+05:30',
      '2026-10-15T19:00:00+05:30',
      '2026-10-15T19:15:00+05:30',
      // A booking's own time, no longer on offer, as the server writes it: 7:10 PM.
      '2026-10-15T13:40:00.000Z',
    ];
    expect(timesByHour(slots, clock).map((h) => [h.label, h.slots.map(clock.time)])).toEqual([
      ['7 PM', ['7:00 PM', '7:10 PM', '7:15 PM']],
      ['11 PM', ['11:45 PM']],
      ['12 AM', ['12:00 AM']],
    ]);
    const tomorrow = timeSlots(branch, 1, new Date(NOW));
    const same = sameTimeIn(tomorrow, '2026-10-15T14:30:00.000Z', clock);
    expect(clock.dateTime(same)).toBe('16 Oct 2026, 8:00 PM');
    expect(sameTimeIn(tomorrow, '2026-10-15T22:00:00.000Z', clock)).toBe(''); // 3:30 AM
    expect(sameTimeIn(tomorrow, '', clock)).toBe('');
  });
});

describe('the booking form and table picker', () => {
  it('opens on today with two guests (and the table given), or on the booking', () => {
    expect(reservationForm(clock, new Date(NOW), undefined, 5)).toMatchObject({
      day: '2026-10-15',
      partySize: 2,
      at: '',
      minutes: 90,
      tables: [5],
    });
    expect(reservationForm(clock, new Date(NOW), reservation({ note: 'Cake' }))).toMatchObject({
      guestName: 'Rahul Mehta',
      day: '2026-10-15',
      tables: [6],
      note: 'Cake',
    });
  });

  it('opens on the day being looked at when it can be booked, else today', () => {
    const on = (day: string) =>
      reservationForm(clock, new Date(NOW), undefined, undefined, day).day;
    expect(on('2026-10-24')).toBe('2026-10-24');
    expect(on('2026-10-14')).toBe('2026-10-15'); // gone
    expect(on('2027-01-10')).toBe('2026-10-15'); // too far ahead
  });

  it('waits for a reservation time before marking best-fit tables', () => {
    const floors = [
      { id: 'ground', name: 'Ground floor', tables: [{ table: 1, seats: 4 }] },
    ] as Pick<AdminFloor, 'id' | 'name' | 'tables'>[];
    const [withoutTime] = tableChoices(floors, [], { at: '', minutes: 90, partySize: 2 });
    const [withTime] = tableChoices(floors, [], {
      at: '2026-10-15T14:00:00.000Z',
      minutes: 90,
      partySize: 2,
    });

    expect(withoutTime!.tables[0]?.bestFit).toBe(false);
    expect(withTime!.tables[0]?.bestFit).toBe(true);
  });

  it('says a table is being cleaned for a booking within the hour, and suggests another', () => {
    const floors = [
      {
        id: 'ground',
        name: 'Ground floor',
        tables: [
          { table: 1, seats: 4, status: 'cleaning' },
          { table: 2, seats: 4, status: 'available' },
        ],
      },
    ] as Pick<AdminFloor, 'id' | 'name' | 'tables'>[];
    const slot = (minutes: number) => ({
      at: new Date(NOW + minutes * MIN).toISOString(),
      minutes: 90,
      partySize: 2,
    });
    const [soon] = tableChoices(floors, [], slot(30), undefined, new Date(NOW));
    expect(soon!.tables.map((c) => [c.table, c.cleaning, c.inUse, c.bestFit])).toEqual([
      [1, true, false, false],
      [2, false, false, true],
    ]);
    // Later tonight: it'll be clean by then.
    const [later] = tableChoices(floors, [], slot(180), undefined, new Date(NOW));
    expect(later!.tables[0]?.cleaning).toBe(false);
  });

  it('checks the name, mobile, time and table, and builds the request', () => {
    const empty = reservationForm(clock, new Date(NOW));
    expect(reservationErrors(empty, branch.mobile, 0)).toEqual({
      guestName: 'name',
      phone: 'phoneLength',
      at: 'time',
      table: 'table',
    });
    expect(reservationErrors({ ...empty, phone: '12345' }, branch.mobile, 0).phone).toBe(
      'phoneLength',
    );
    const filled = {
      ...empty,
      guestName: '  Rahul  ',
      phone: '9876501234',
      at: '2026-10-15T19:00:00+05:30',
      tables: [6, 7],
      note: '  ',
    };
    expect(reservationErrors(filled, branch.mobile, 8)).toEqual({});
    // Eight guests on tables seating six between them: held back.
    expect(reservationErrors({ ...filled, partySize: 8 }, branch.mobile, 6)).toEqual({
      table: 'seats',
    });
    expect(reservationInput(filled)).toEqual({
      table: 6,
      tables: [6, 7],
      guestName: 'Rahul',
      phone: '9876501234',
      partySize: 2,
      at: '2026-10-15T19:00:00+05:30',
      minutes: 90,
    });
  });

  it('marks tables booked then, too small, and the smallest free one that fits', () => {
    const floors = [
      {
        id: 'ground',
        name: 'Ground floor',
        tables: [
          { table: 1, seats: 2 },
          { table: 6, seats: 4 },
          { table: 7, seats: 4 },
          { table: 8, seats: 8 },
        ],
      },
    ] as Pick<AdminFloor, 'id' | 'name' | 'tables'>[];
    // The form passes itself, with the table picked so far.
    const form = { at: '2026-10-15T14:00:00.000Z', minutes: 90, partySize: 3, tables: [] };
    const [ground] = tableChoices(floors, [reservation()], form);
    expect(
      ground!.tables.map(({ table, clash, tooSmall, bestFit }) => ({
        table,
        clash: clash?.id,
        tooSmall,
        bestFit,
      })),
    ).toEqual([
      { table: 1, clash: undefined, tooSmall: true, bestFit: false },
      { table: 6, clash: 'R1001', tooSmall: false, bestFit: false },
      { table: 7, clash: undefined, tooSmall: false, bestFit: true },
      { table: 8, clash: undefined, tooSmall: false, bestFit: false },
    ]);
    // Changing R1001, its own table is free.
    const [own] = tableChoices(
      floors,
      [reservation()],
      { ...reservation(), partySize: 4 },
      'R1001',
    );
    expect(own!.tables.find((c) => c.table === 6)).toMatchObject({ bestFit: true });
    // Its party has come and gone, the table freed: it can be booked again.
    const [left] = tableChoices(floors, [reservation({ status: 'seated', here: [] })], form);
    expect(left!.tables.find((c) => c.table === 6)).toMatchObject({
      clash: undefined,
      bestFit: true,
    });
  });

  it('suggests the fewest free tables in one area for a party no table seats alone', () => {
    const floors = [
      {
        id: 'ground',
        name: 'Ground floor',
        tables: [
          { table: 1, seats: 2 },
          { table: 2, seats: 3 },
          { table: 4, seats: 4 },
          { table: 5, seats: 4 },
          { table: 6, seats: 4 },
        ],
      },
      {
        id: 'patio',
        name: 'Patio',
        tables: [{ table: 20, seats: 6 }],
      },
    ] as Pick<AdminFloor, 'id' | 'name' | 'tables'>[];
    const slot = (partySize: number) => ({
      at: '2026-10-15T14:00:00.000Z',
      minutes: 90,
      partySize,
    });
    const suggest = (partySize: number, reservations: Reservation[] = []) =>
      suggestTables(tableChoices(floors, reservations, slot(partySize)), partySize);
    // One table seats them: the smallest.
    expect(suggest(3)).toEqual([2]);
    // Eight: two tables of 4, side by side; never across areas.
    expect(suggest(8)).toEqual([4, 5]);
    // Table 5 booked then: the next two of 4.
    expect(suggest(8, [reservation({ table: 5, tables: [5] })])).toEqual([4, 6]);
    // Nine: three tables, the fewest seats to spare (2 + 3 + 4).
    expect(suggest(9)).toEqual([1, 2, 4]);
    // More than any area seats: nothing to suggest.
    expect(suggest(20)).toEqual([]);
    // Each table suggested is marked Best fit.
    const [ground] = tableChoices(floors, [], slot(8));
    expect(ground!.tables.filter((c) => c.bestFit).map((c) => c.table)).toEqual([4, 5]);
  });

  it('finds the best fit for a big party in a big room at once', () => {
    const room = (count: number, seats: (table: number) => number) =>
      [
        {
          id: 'hall',
          name: 'Hall',
          tables: Array.from({ length: count }, (_, i) => ({ table: i + 1, seats: seats(i + 1) })),
        },
      ] as Pick<AdminFloor, 'id' | 'name' | 'tables'>[];
    const suggest = (floors: ReturnType<typeof room>, partySize: number) =>
      suggestTables(
        tableChoices(floors, [], { at: '2026-10-15T14:00:00.000Z', minutes: 90, partySize }),
        partySize,
      );
    // Trying every set of 6 of 60 tables is 50 million of them.
    expect(
      suggest(
        room(60, () => 2),
        12,
      ),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      suggest(
        room(60, () => 4),
        20,
      ),
    ).toEqual([1, 2, 3, 4, 5]);
    // The fewest seats to spare first (6 + 5, not 6 + 6), then the closest numbers.
    expect(
      suggest(
        room(40, (n) => (n === 9 || n === 30 ? 5 : n % 10 === 0 ? 6 : 2)),
        11,
      ),
    ).toEqual([9, 10]);
  });

  it("doesn't suggest a table with guests at it now (paid and still seated too) for a booking soon", () => {
    const floors = [
      {
        id: 'ground',
        name: 'Ground floor',
        tables: [
          { table: 6, seats: 4, status: 'paidSeated' },
          { table: 7, seats: 4, status: 'available' },
        ],
      },
    ] as Pick<AdminFloor, 'id' | 'name' | 'tables'>[];
    const slot = { at: '2026-10-15T14:00:00.000Z', minutes: 90, partySize: 4 };
    // 30 minutes before: table 6's guests are still there, so 7 is the suggestion.
    const [soon] = tableChoices(floors, [], slot, undefined, new Date('2026-10-15T13:30:00Z'));
    expect(soon!.tables.map(({ table, inUse, bestFit }) => ({ table, inUse, bestFit }))).toEqual([
      { table: 6, inUse: true, bestFit: false },
      { table: 7, inUse: false, bestFit: true },
    ]);
    // Tonight, hours away: who sits there now doesn't matter; the smallest fit wins again.
    const [later] = tableChoices(floors, [], slot, undefined, new Date('2026-10-15T09:00:00Z'));
    expect(later!.tables.find((c) => c.table === 6)).toMatchObject({ inUse: false, bestFit: true });
  });
});

describe('the history', () => {
  const LATER = Date.parse('2026-10-17T06:00:00Z'); // two days on
  const list = [
    reservation({ id: 'R1001', status: 'seated' }),
    reservation({ id: 'R1002', status: 'noShow', partySize: 2 }),
    reservation({ id: 'R1003', status: 'cancelled', guestName: 'Priya' }),
    // Never marked: still booked, its hold long over.
    reservation({ id: 'R1004', guestName: 'Kabir', at: '2026-10-16T14:00:00.000Z' }),
    // Still to come today: not "not marked".
    reservation({ id: 'R1005', at: '2026-10-17T13:30:00.000Z' }),
  ];

  it('marks a booking "not marked" only once its hold is over', () => {
    const r = reservation(); // 7:00 PM for 90 minutes
    expect(isUnmarked(r, Date.parse('2026-10-15T14:59:00Z'))).toBe(false);
    expect(isUnmarked(r, Date.parse('2026-10-15T15:00:00Z'))).toBe(true);
    expect(isUnmarked(reservation({ status: 'seated' }), LATER)).toBe(false);
  });

  it('counts and filters: came, no-shows, cancelled, not marked; the latest first', () => {
    expect(historyCounts(list, LATER)).toEqual({
      all: 5,
      seated: 1,
      noShow: 1,
      cancelled: 1,
      unmarked: 1,
    });
    expect(filterHistory(list, 'all', '', LATER).map((r) => r.id)).toEqual([
      'R1005',
      'R1004',
      'R1003',
      'R1002',
      'R1001',
    ]);
    expect(filterHistory(list, 'unmarked', '', LATER).map((r) => r.id)).toEqual(['R1004']);
    expect(filterHistory(list, 'all', 'priya', LATER).map((r) => r.id)).toEqual(['R1003']);
  });

  it('sums up the days: guests who came and the share that showed up', () => {
    // Due: the one that came, the no-show and the one never marked; 1 of 3 came.
    expect(historySummary(list, LATER)).toEqual({
      bookings: 5,
      guests: 4,
      noShows: 1,
      cancelled: 1,
      showRate: 33,
    });
    expect(historySummary([], LATER).showRate).toBeNull();
  });

  it('puts the bookings under their day, in the order given', () => {
    const days = byDay(filterHistory(list, 'all', '', LATER), clock);
    expect(days.map((d) => [d.day, d.reservations.length])).toEqual([
      ['2026-10-17', 1],
      ['2026-10-16', 1],
      ['2026-10-15', 3],
    ]);
  });
});
