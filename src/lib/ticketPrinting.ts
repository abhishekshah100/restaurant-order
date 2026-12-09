import type { TicketSlipRef } from '@/api/contracts';
import type { Branch } from '@/types/branch';
import type { Order, OrderItem } from '@/types/order';
import {
  MAIN_KITCHEN,
  changeSlips,
  itemChanges,
  kitchenTickets,
  slipsFor,
  type CategoryOf,
  type KitchenTicket,
  type KotSlip,
} from './kitchenBoard';

/*
 * Station slips printed without a station screen (ADR-063, Phase 2): each round's slip at each
 * station has a version (placed, changed, cancelled) and the version a device printed. A device
 * claims a slip before printing it (POST …/orders/tickets/claim): the first to claim prints it,
 * so a print desk and a station screen never both print one.
 */

/** A slip's station on a round: "A105:2:bar". */
export const slipKey = (ticket: Pick<KitchenTicket, 'key'>, station: string) =>
  `${ticket.key}:${station}`;

/** A claimed slip's key, as the server names it: "A105:2:bar". */
export const refKey = (ref: TicketSlipRef) => `${ref.order}:${String(ref.round)}:${ref.station}`;

/**
 * What a device asks for to print a slip: its round, station and version now. None for a round
 * without printing state (no backend, a round from before): that slip prints as it is.
 */
export function claimOf(slip: KotSlip): (TicketSlipRef & { version: string }) | undefined {
  const version = slip.ticket.printing?.[slip.station]?.version;
  return version === undefined
    ? undefined
    : { order: slip.ticket.orderId, round: slip.ticket.round, station: slip.station, version };
}

/** A slip's version on this device: "A105:2:bar@2026-12-07T…": printed once each. */
export const versionKey = (slip: KotSlip) =>
  `${slipKey(slip.ticket, slip.station)}@${slip.ticket.printing?.[slip.station]?.version ?? ''}`;

/**
 * The slips a print desk prints for its stations (`chosen`; 'all': every one), oldest first:
 * every round not yet served whose slip at a station hasn't been printed at its version. Never
 * printed: NEW (none when nothing's left to make there). Printed and since cancelled, or left
 * with nothing to make: CANCELLED. Printed and since changed: CHANGED, with what came on and off
 * when this desk printed the slip before (`printed`: the dishes it printed, by slipKey), else
 * just the dishes now. A cancelled round never printed has nothing to take back: none.
 */
export function waitingSlips(
  tickets: readonly KitchenTicket[],
  chosen: readonly string[] | 'all',
  stationsOn: boolean,
  categoryOf: CategoryOf,
  printed: ReadonlyMap<string, readonly OrderItem[]> = new Map(),
  order: readonly string[] = [],
): KotSlip[] {
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return tickets.flatMap((ticket) => {
    if (ticket.doneAt || !ticket.printing) return [];
    return Object.entries(ticket.printing)
      .filter(([station, p]) => {
        const done = p.printed !== null && Date.parse(p.printed) >= Date.parse(p.version);
        return !done && (chosen === 'all' || chosen.includes(station));
      })
      .sort(([a], [b]) => rank(a) - rank(b))
      .flatMap(([station, p]): KotSlip[] => {
        const items = stationsOn
          ? ticket.items.filter((item) => (categoryOf(item) ?? MAIN_KITCHEN) === station)
          : ticket.items;
        const making = items.some((item) => item.quantity > 0);
        const slip = { ticket: { ...ticket, items }, station };
        // Never printed: nothing to take back.
        if (p.printed === null)
          return making && !ticket.cancelledAt ? [{ ...slip, kind: 'new' }] : [];
        if (ticket.cancelledAt) return [{ ...slip, kind: 'cancelled' }];
        const before = printed.get(slipKey(ticket, station));
        if (!making) {
          return [
            { ticket: { ...ticket, items: [...(before ?? items)] }, station, kind: 'cancelled' },
          ];
        }
        return [{ ...slip, kind: 'changed', ...(before ? itemChanges(before, items) : {}) }];
      });
  });
}

/** A slip to test the printer with: "Kitchen order", the note, when it was printed. */
export function testSlip(at: string, note: string): KotSlip {
  return {
    station: MAIN_KITCHEN,
    kind: 'new',
    ticket: {
      key: 'test',
      orderId: 'TEST',
      round: 1,
      roundCount: 1,
      mode: 'takeaway',
      customerName: '',
      source: 'staff',
      placedAt: at,
      status: 'received',
      stage: 'new',
      items: [],
      itemCount: 0,
      kitchenNote: note,
      dueAt: at,
      lastLane: 'new',
      timeline: [],
    },
  };
}

/**
 * Station tickets printed from the order pad or an order's detail: a round just sent (each
 * station's slip), a round changed (CHANGED / CANCELLED where its dishes changed, from `before`),
 * or the order printed again (every round not cancelled, marked COPY).
 */
export type TicketJob =
  | { kind: 'sent'; order: Order; round: number; printed?: boolean }
  | {
      kind: 'changed';
      order: Order;
      round: number;
      before: readonly OrderItem[];
      printed?: boolean;
    }
  | { kind: 'copy'; order: Order };

/** The latest round of an order (the one a waiter just added). */
export const lastRound = (order: Order) =>
  Math.max(1, ...(order.rounds ?? []).map((round) => round.number));

/**
 * A job's slips, one per station in the branch's order (`order`), and whether they're claimed
 * first (sent and changed: a slip prints once on any device; `printed`: the server marked them
 * printed for this device when they were sent; a copy prints as asked).
 */
export function jobSlips(
  job: TicketJob,
  branch: Pick<Branch, 'modes'>,
  stationsOn: boolean,
  categoryOf: CategoryOf,
  order: readonly string[] = [],
): { slips: KotSlip[]; claim: boolean } {
  const tickets = kitchenTickets([job.order], branch);
  const slips = (ticket: KitchenTicket) => slipsFor(ticket, 'all', stationsOn, categoryOf, order);
  if (job.kind === 'copy') {
    return {
      claim: false,
      slips: tickets
        .filter((ticket) => !ticket.cancelledAt)
        .flatMap(slips)
        .map((slip) => ({ ...slip, copy: true })),
    };
  }
  const claim = job.printed !== true;
  const ticket = tickets.find((t) => t.round === job.round);
  if (!ticket) return { claim, slips: [] };
  if (job.kind === 'sent') return { claim, slips: slips(ticket) };
  const change = { ticket, kind: 'changed' as const, before: job.before };
  return { claim, slips: changeSlips(change, 'all', stationsOn, categoryOf, order) };
}
