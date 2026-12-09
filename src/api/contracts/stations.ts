/*
 * Preparation stations (restaurant-backend › ADR-063, plan feature `prepStations`, backend only):
 * the places a branch makes dishes in (kitchen, bar, coffee counter…) and which categories and
 * dishes go to each. One main kitchen always exists; anything not sent elsewhere goes there.
 */

/** A station: `id` is its code ("bar"), kept when it's renamed. */
export interface PrepStation {
  id: string;
  name: string;
  /** The main kitchen: can't be removed, gets every dish not sent elsewhere. */
  main?: true;
  /** What its tickets are called ("KOT", "BOT", or the owner's name for them). */
  ticket?: string;
  /** The owner named its tickets (else `ticket` is the default). */
  ticketSet?: true;
}

/**
 * PATCH …/stations/:station: a new name, and what its tickets are called (2–6 letters or
 * digits; null for the default). 400 `field` name / ticket, `reason` duplicate / format.
 */
export interface StationChangeRequest {
  name?: string;
  ticket?: string | null;
}

/** GET …/stations, and every change's answer. */
export interface StationsResponse {
  /** In the order the branch shows them. */
  stations: PrepStation[];
  /** Category id → station id, for categories not at the main kitchen. */
  categories: Record<string, string>;
  /** Dish slug → station id, for dishes sent somewhere other than their category's station. */
  dishes: Record<string, string>;
  /** The package's stations per branch; absent when unlimited (a branch over it keeps its own). */
  limit?: number;
}

/**
 * PATCH …/stations/assignments: where categories (by id) and dishes (by slug) go. null sends a
 * category to the main kitchen, a dish back to its category's station.
 */
export interface StationAssignRequest {
  categories?: Record<string, string | null>;
  dishes?: Record<string, string | null>;
}
