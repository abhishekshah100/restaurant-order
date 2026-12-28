/*
 * Reports › Kitchen times: GET /admin/branches/:branchId/reports/kitchen?from=&to=&station=
 * (`reports.view`, plan feature `kitchenActivity`, backend only; restaurant-backend › ADR-091).
 * Minutes have one decimal.
 */

/** Tickets of a span, a day, an hour or a station, and how long they took. */
export interface KitchenTimes {
  /** Tickets (rounds sent to the kitchen), cancelled ones left out. */
  tickets: number;
  /** Of those, the ones with a ready time to count: what the averages and `late` are of. */
  timed: number;
  /** Average minutes from ordered to ready; null without any. */
  averageReady: number | null;
  /** Timed tickets ready after their due time (the kitchen board's). */
  late: number;
}

export interface KitchenFigures extends KitchenTimes {
  /** Dishes on the tickets, by quantity. */
  items: number;
  /** Average minutes from ordered to cooking, and from cooking to ready; null without any. */
  averageStart: number | null;
  averageCook: number | null;
  /** 9 in 10 tickets were ready within these minutes; null without any. */
  nineInTen: number | null;
  /** How many minutes late the late ones were, on average; null without any. */
  averageLate: number | null;
  /** Still being made now (today's). */
  open: number;
  /** Never marked ready on the board, or hours too late to be a real time. */
  unmarked: number;
  cancelled: number;
}

/** A dish that took long, on the tickets that waited for it. */
export interface KitchenDish {
  /** On the menu under this slug; null once removed. */
  slug: string | null;
  name: string;
  veg: boolean;
  tickets: number;
  averageReady: number;
  /** The menu's prep time now, in minutes (a range's longest); null where none is set. */
  menuMinutes: number | null;
  late: number;
}

export interface KitchenReport {
  from: string;
  to: string;
  /**
   * The span just before, as long, that `before` is of (cut short at the package's history);
   * `upTo` as in the Sales report.
   */
  previous: { from: string; to: string; upTo?: string };
  /** The station asked for, or null: whole tickets. */
  station: string | null;
  totals: KitchenFigures;
  before: KitchenFigures;
  /** Every day of the span, in order (by when the ticket was ordered). */
  days: (KitchenTimes & { day: string })[];
  /** The 24 hours of the branch's clock, by when the ticket was ordered. */
  hours: (KitchenTimes & { hour: number })[];
  /** Each station's part of the tickets, in the branch's order; none with one kitchen. */
  stations: (KitchenTimes & { id: string; name: string })[];
  /** The slowest dishes, slowest first (made on at least 3 timed tickets). */
  dishes: KitchenDish[];
  /** ISO. */
  generatedAt: string;
}
