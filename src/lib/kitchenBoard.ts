import type { KitchenStep } from '@/api/contracts';
import type { Branch, OrderMode } from '@/types/branch';
import type { CategoryId } from '@/types/menu';
import type {
  KitchenMarks,
  Order,
  OrderEvent,
  OrderItem,
  OrderRound,
  OrderStatus,
  RoundStationPart,
  TicketPrinting,
} from '@/types/order';
import type { ModeFilter } from './adminOrders';

/*
 * The kitchen board's logic, pure: every round of today's orders (GET
 * /admin/branches/:branchId/orders) as a ticket, the lane it's in (new, cooking, ready), how
 * late it is, the filters, the all-day counts and the board's numbers. No data of its own: the
 * kitchen reads the same orders guests and waiters place.
 */

/** Where a round is for the kitchen. */
export type KitchenStage = 'new' | 'cooking' | 'ready' | 'done' | 'cancelled';

/** The board's columns, in the order food moves through them. */
export const KITCHEN_LANES = ['new', 'cooking', 'ready'] as const;
export type KitchenLane = (typeof KITCHEN_LANES)[number];
/** On a narrow screen New and Cooking are one list, so a started ticket keeps its place. */
export const NARROW_LANES = ['toCook', 'ready'] as const;
export type NarrowLane = (typeof NARROW_LANES)[number];

/**
 * The kitchen's stage for an order (or round) status. Delivery is done once it's with the
 * rider; dine-in and takeaway wait in Ready until they're served or collected.
 */
export function kitchenStage(status: OrderStatus): KitchenStage {
  switch (status) {
    case 'received':
      return 'new';
    case 'preparing':
      return 'cooking';
    case 'ready':
      return 'ready';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'done';
  }
}

const isOnBoard = (stage: KitchenStage): stage is KitchenLane =>
  (KITCHEN_LANES as readonly string[]).includes(stage);

/** The next step the kitchen can mark on a round in a lane (none once it's ready). */
export const nextKitchenStep = (stage: KitchenStage): KitchenStep | null =>
  stage === 'new' ? 'preparing' : stage === 'cooking' ? 'ready' : null;

/** The status a round has once the kitchen marks a step. */
const statusAfter = (step: KitchenStep, mode: OrderMode): OrderStatus =>
  step === 'received' || step === 'preparing'
    ? step
    : mode === 'delivery'
      ? 'outForDelivery'
      : 'ready';

/**
 * How long the kitchen has for a dine-in round, until branches carry their own: the time the
 * mock kitchen takes (api/mock/kitchen), within the "18–22 min" guests are told.
 */
const DINE_IN_TARGET_MINUTES = 18;

/** A ticket is "due soon" in the last part of its time: this share, and at least the minutes. */
const SOON_SHARE = 0.25;
const SOON_MIN_MINUTES = 3;

/** Food waiting at the pass longer than this is going cold. */
const READY_WAIT_MINUTES = 5;

const MINUTE_MS = 60_000;

/** One round of an order, as the kitchen cooks it. */
export interface KitchenTicket {
  /** Unique on the board: "A105:2". */
  key: string;
  orderId: string;
  /** The order's token today ("Token 12"), what the pass calls out; none on older orders. */
  token?: number;
  /** The round's number (1 for an order of one round). */
  round: number;
  /** Rounds on the order, not cancelled (the ticket says "Round 2 of 3" when more than one). */
  roundCount: number;
  mode: OrderMode;
  table?: number;
  customerName: string;
  /** Ordered on the guest's phone, or taken by a waiter (no guest session). */
  source: 'guest' | 'staff';
  /** The timeline's note when it was placed: "Taken by Abhishek". Staff orders only. */
  takenBy?: string;
  /** ISO. */
  placedAt: string;
  status: OrderStatus;
  stage: KitchenStage;
  items: OrderItem[];
  /** Items, counted by quantity. */
  itemCount: number;
  kitchenNote?: string;
  /** The table's guests have an allergy (their note says what, when it does). */
  allergy?: { text?: string };
  /** Takeaway: ISO, when the guest collects it. */
  pickupAt?: string;
  /** Takeaway: chosen "as soon as possible" rather than a slot. */
  asap?: boolean;
  /** Delivery: the area it goes to. */
  deliveryArea?: string;
  /** ISO: when it should be ready (see ticketDueAt). */
  dueAt: string;
  /** ISO: when it was ready (handed to the rider, for delivery), once it is. */
  readyAt?: string;
  /** ISO: when it was served or collected, once it is. */
  doneAt?: string;
  /** ISO: when it was cancelled, if it was. */
  cancelledAt?: string;
  /** ISO: cancelled, and the kitchen put it away (Dismiss, on any screen). */
  dismissedAt?: string;
  /** The lane it was in last (a cancelled ticket shows there for a while). */
  lastLane: KitchenLane;
  /** ISO: when its items were last changed after it was sent. */
  changedAt?: string;
  /** A waiter marked the order rush: first in its lane. */
  rush?: boolean;
  /** A guest's takeaway or delivery whose number no code confirmed ("Number not confirmed"). */
  phoneUnconfirmed?: boolean;
  kitchen?: KitchenMarks;
  timeline: OrderEvent[];
  /** Preparation stations: each station's part of the round and how far it is. */
  parts?: RoundStationPart[];
  /** Its ticket number at each station, by station id ("KOT 23" is `{ kitchen: 23 }`). */
  tickets?: Record<string, number>;
  /** Each station's slip for printing: its version and the version printed (backend only). */
  printing?: Record<string, TicketPrinting>;
  /**
   * Shown at one preparation station (ticketAtStation): its stage is that station's part, and
   * its steps move only that part.
   */
  station?: string;
}

/** The rounds of an order; an order without rounds (the drawn history) is one round. */
function roundsOf(order: Order): OrderRound[] {
  return (
    order.rounds ?? [
      {
        number: 1,
        placedAt: order.placedAt,
        status: order.status,
        items: order.items,
        timeline: order.timeline,
        kitchenNote: order.kitchenNote,
        changeableUntil: order.placedAt,
        servedAt: order.servedAt,
        kitchen: order.kitchen,
      },
    ]
  );
}

/** ISO: `minutes` after `iso`. */
const plusMinutes = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * MINUTE_MS).toISOString();

/**
 * When a round should be ready: a takeaway at its pickup time; a delivery within the branch's
 * prep time (so the rider can leave), or its slowest dish's if longer; dine-in when its slowest
 * dish is done (the menu's prep times), DINE_IN_TARGET_MINUTES when none says.
 */
function ticketDueAt(
  order: Pick<Order, 'mode' | 'pickup'>,
  placedAt: string,
  branch: Pick<Branch, 'modes'>,
  /** The minutes its slowest dish takes, from the menu. */
  slowestDish: number | null = null,
): string {
  if (order.mode === 'takeaway' && order.pickup) return order.pickup.at;
  if (order.mode === 'delivery') {
    return plusMinutes(placedAt, Math.max(branch.modes.delivery.prepMinutes, slowestDish ?? 0));
  }
  return plusMinutes(placedAt, slowestDish ?? DINE_IN_TARGET_MINUTES);
}

/** How long a dish takes, by its slug (the menu's prep time), or null where none says. */
export type PrepOf = (dishSlug: string) => number | null;

/** ISO of the first event in `statuses` that says when it happened. */
const eventAt = (timeline: readonly OrderEvent[], statuses: readonly OrderStatus[]) =>
  timeline.find((e) => statuses.includes(e.status) && e.at)?.at;

const quantity = (items: readonly OrderItem[]) => items.reduce((n, item) => n + item.quantity, 0);

/** The longest prep time among the items' dishes, or null where none says. */
function slowest(items: readonly OrderItem[], prepOf: PrepOf): number | null {
  const minutes = items.map((item) => prepOf(item.dishSlug)).filter((m) => m !== null);
  return minutes.length > 0 ? Math.max(...minutes) : null;
}

/** Every round of the orders as a ticket, oldest first (due by its slowest dish, with `prepOf`). */
export function kitchenTickets(
  orders: readonly Order[],
  branch: Pick<Branch, 'modes'>,
  prepOf: PrepOf = () => null,
): KitchenTicket[] {
  const tickets = orders.flatMap((order) => {
    const rounds = roundsOf(order);
    const roundCount = rounds.filter((r) => r.status !== 'cancelled').length;
    // A waiter's order has no guest session; the drawn history has none either, but marks the
    // guest's own visits ("you").
    const staff = !order.sessionId && order.placedBy !== 'you';
    return rounds.map((round): KitchenTicket => {
      // A cancelled order cancels every round still open.
      const status = order.status === 'cancelled' ? 'cancelled' : round.status;
      const { timeline, kitchen } = round;
      return {
        key: `${order.id}:${round.number}`,
        orderId: order.id,
        ...(order.token !== undefined ? { token: order.token } : {}),
        round: round.number,
        roundCount,
        mode: order.mode,
        ...(order.table !== undefined ? { table: order.table } : {}),
        customerName: order.customerName,
        source: staff ? 'staff' : 'guest',
        ...(staff && timeline[0]?.note ? { takenBy: timeline[0].note } : {}),
        placedAt: round.placedAt,
        status,
        stage: kitchenStage(status),
        items: round.items,
        itemCount: quantity(round.items),
        ...(round.kitchenNote ? { kitchenNote: round.kitchenNote } : {}),
        ...(order.tableNote?.tags.includes('allergy')
          ? { allergy: order.tableNote.text ? { text: order.tableNote.text } : {} }
          : {}),
        ...(order.pickup ? { pickupAt: order.pickup.at, asap: order.pickup.asap } : {}),
        ...(order.delivery ? { deliveryArea: order.delivery.address.area } : {}),
        dueAt: ticketDueAt(order, round.placedAt, branch, slowest(round.items, prepOf)),
        readyAt: kitchen?.ready?.at ?? eventAt(timeline, ['ready', 'outForDelivery']),
        doneAt: round.servedAt ?? eventAt(timeline, ['served', 'pickedUp', 'delivered']),
        cancelledAt: eventAt(timeline, ['cancelled']),
        ...(round.dismissedAt ? { dismissedAt: round.dismissedAt } : {}),
        lastLane: eventAt(timeline, ['ready', 'outForDelivery'])
          ? 'ready'
          : eventAt(timeline, ['preparing'])
            ? 'cooking'
            : 'new',
        ...(round.changedAt ? { changedAt: round.changedAt } : {}),
        ...(order.rush ? { rush: true } : {}),
        ...(order.phoneUnconfirmed ? { phoneUnconfirmed: true } : {}),
        ...(kitchen ? { kitchen } : {}),
        timeline,
        ...(round.stations ? { parts: round.stations } : {}),
        ...(round.tickets ? { tickets: round.tickets } : {}),
        ...(round.printing ? { printing: round.printing } : {}),
      };
    });
  });
  return tickets.sort((a, b) => a.placedAt.localeCompare(b.placedAt));
}

/** How a ticket is doing against its time. */
export type TicketUrgency = 'onTime' | 'soon' | 'late';

/**
 * New and cooking tickets: late past their due time, due soon in its last stretch. Ready ones:
 * late once the food has waited at the pass longer than READY_WAIT_MINUTES.
 */
export function ticketUrgency(ticket: KitchenTicket, now: Date): TicketUrgency {
  const t = now.getTime();
  if (ticket.stage === 'ready') {
    const since = ticket.readyAt ? Date.parse(ticket.readyAt) : t;
    return t - since > READY_WAIT_MINUTES * MINUTE_MS ? 'late' : 'onTime';
  }
  const due = Date.parse(ticket.dueAt);
  if (t > due) return 'late';
  const span = due - Date.parse(ticket.placedAt);
  const soon = Math.max(SOON_MIN_MINUTES * MINUTE_MS, span * SOON_SHARE);
  return due - t <= soon ? 'soon' : 'onTime';
}

/** Minutes left until the ticket is due (negative once it's late). */
export const minutesLeft = (ticket: KitchenTicket, now: Date) =>
  Math.ceil((Date.parse(ticket.dueAt) - now.getTime()) / MINUTE_MS);

/** ISO: when the kitchen should start a takeaway to have it ready for its slot. */
export const ticketStartBy = (ticket: KitchenTicket, branch: Pick<Branch, 'modes'>) =>
  plusMinutes(ticket.dueAt, -branch.modes.takeaway.prepMinutes);

/** A takeaway for a later slot that the kitchen needn't start yet. */
export function isScheduled(
  ticket: KitchenTicket,
  now: Date,
  branch: Pick<Branch, 'modes'>,
): boolean {
  if (ticket.stage !== 'new' || ticket.mode !== 'takeaway' || ticket.asap) return false;
  return now.getTime() < Date.parse(ticketStartBy(ticket, branch));
}

/* ---------- Filters ---------- */

/**
 * What a kitchen screen shows: every dish (`all`), one station's, or the pass (`pass`): whole
 * tickets with how far along each station is, to call them ready. A station is a menu category
 * (starters, mains, pizza…), or with Preparation stations one of the branch's own (kitchen, bar).
 */
export type StationFilter = 'all' | 'pass' | CategoryId;

/** The pass: the screen that sees every station's progress and calls tickets ready. */
export const PASS_STATION = 'pass';

export interface TicketFilters {
  mode: ModeFilter;
  station: StationFilter;
  query: string;
}

/**
 * The station an item is made at: its dish's menu category (when it's still on the menu), or
 * with Preparation stations the station it was sent to.
 */
export type CategoryOf = (item: Pick<OrderItem, 'dishSlug' | 'station'>) => string | undefined;

/** The ticket's items cooked at the station (every item for All stations and the pass). */
export const stationItems = (
  ticket: Pick<KitchenTicket, 'items'>,
  station: StationFilter,
  categoryOf: CategoryOf,
) =>
  station === 'all' || station === PASS_STATION
    ? ticket.items
    : ticket.items.filter((item) => categoryOf(item) === station);

/** A station's part as a lane: handed over to a waiter is done (off its screen). */
const PART_STAGE: Record<RoundStationPart['status'], KitchenStage> = {
  new: 'new',
  cooking: 'cooking',
  ready: 'ready',
  handedOver: 'done',
};

/**
 * The ticket as one preparation station sees it: in the lane of that station's own part (Ready
 * once the bar has its drinks ready, while the kitchen still cooks), its steps for that station
 * only. A round made at the main kitchen alone has no parts: its own stage is the station's.
 */
export function ticketAtStation(ticket: KitchenTicket, station: string): KitchenTicket {
  const part =
    ticket.stage === 'cancelled' ? undefined : ticket.parts?.find((p) => p.id === station);
  if (!part) return { ...ticket, station };
  const stage = PART_STAGE[part.status];
  const ready = stage === 'ready' || stage === 'done';
  const { readyAt: _readyAt, ...rest } = ticket;
  return {
    ...rest,
    station,
    stage,
    ...(ready && (part.readyAt ?? ticket.readyAt)
      ? { readyAt: part.readyAt ?? ticket.readyAt }
      : {}),
  };
}

/** A round's own key ("A105:2"), also for its cards at each station on All stations. */
export const roundKey = (ticket: Pick<KitchenTicket, 'orderId' | 'round'>) =>
  `${ticket.orderId}:${String(ticket.round)}`;

/**
 * All stations with preparation stations: a round still being made at more than one station
 * becomes one card per station ("A105:2@bar"), each in the lane of that station's own part, as
 * the station's screen shows it, so the bar's drinks aren't in Cooking because the kitchen
 * started. Once every part is ready (or cancelled) it's one card again.
 */
export function ticketsByStation(tickets: readonly KitchenTicket[]): KitchenTicket[] {
  return tickets.flatMap((ticket) =>
    (ticket.stage === 'new' || ticket.stage === 'cooking') && (ticket.parts?.length ?? 0) > 1
      ? (ticket.parts ?? []).map((part) => ({
          ...ticketAtStation(ticket, part.id),
          key: `${ticket.key}@${part.id}`,
        }))
      : [ticket],
  );
}

/** The main kitchen's id: where items without a station go, and every item with one kitchen. */
export const MAIN_KITCHEN = 'kitchen';

/** A printed ticket (KOT, BOT…): one station's dishes of a round, new, changed or cancelled. */
export interface KotSlip {
  /** The round, its `items` this slip's dishes only. */
  ticket: KitchenTicket;
  /** The station it's for (its id; the main kitchen with one kitchen). */
  station: string;
  kind: 'new' | 'changed' | 'cancelled';
  /** Changed: what came on (with how many more). */
  added?: OrderItem[];
  /** Changed: what came off (with how many fewer). */
  removed?: OrderItem[];
  /** Printed again from the print desk's list: marked COPY. */
  copy?: boolean;
}

/**
 * The slips a screen prints for a ticket. With one kitchen: the whole ticket. With preparation
 * stations: on a station's screen, its dishes (none: nothing); on All stations or the Pass, one
 * slip per station in the branch's order, so a single printer still gives each its own.
 */
export function slipsFor(
  ticket: KitchenTicket,
  screen: StationFilter,
  stationsOn: boolean,
  categoryOf: CategoryOf,
  order: readonly string[] = [],
): KotSlip[] {
  if (!stationsOn) return [{ ticket, station: MAIN_KITCHEN, kind: 'new' }];
  if (screen !== 'all' && screen !== PASS_STATION) {
    const items = stationItems(ticket, screen, categoryOf);
    return items.length > 0 ? [{ ticket: { ...ticket, items }, station: screen, kind: 'new' }] : [];
  }
  const groups = new Map<string, OrderItem[]>();
  for (const item of ticket.items) {
    const station = categoryOf(item) ?? MAIN_KITCHEN;
    groups.set(station, [...(groups.get(station) ?? []), item]);
  }
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...groups.entries()]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([station, items]) => ({ ticket: { ...ticket, items }, station, kind: 'new' as const }));
}

/** One line as the kitchen makes it: the dish, its size and choices, its note (not how many). */
const lineKey = (item: OrderItem) =>
  JSON.stringify([item.dishSlug, item.variant ?? '', item.details, item.note ?? '']);

/**
 * What a change did to a station's dishes: lines added (or more of them) and removed (or
 * fewer), each with the difference as its quantity. Only what's still to make counts.
 */
export function itemChanges(
  before: readonly OrderItem[],
  after: readonly OrderItem[],
): { added: OrderItem[]; removed: OrderItem[] } {
  const count = (items: readonly OrderItem[]) => {
    const lines = new Map<string, { item: OrderItem; quantity: number }>();
    for (const item of items) {
      if (item.quantity <= 0) continue;
      const key = lineKey(item);
      const line = lines.get(key);
      lines.set(key, { item, quantity: (line?.quantity ?? 0) + item.quantity });
    }
    return lines;
  };
  const was = count(before);
  const now = count(after);
  const added: OrderItem[] = [];
  const removed: OrderItem[] = [];
  for (const [key, { item, quantity }] of now) {
    const more = quantity - (was.get(key)?.quantity ?? 0);
    if (more > 0) added.push({ ...item, quantity: more });
  }
  for (const [key, { item, quantity }] of was) {
    const fewer = quantity - (now.get(key)?.quantity ?? 0);
    if (fewer > 0) removed.push({ ...item, quantity: fewer });
  }
  return { added, removed };
}

/**
 * The slips a ticket's change or cancel prints on a screen (what `slipsFor` gives, station by
 * station): CANCELLED with the dishes it had; CHANGED with what came on and off, only for a
 * station whose dishes changed (one left with none prints CANCELLED). None: nothing of this
 * screen's changed. `before`: the dishes when last seen (unknown: the whole ticket, as changed).
 */
export function changeSlips(
  change: { ticket: KitchenTicket; kind: 'changed' | 'cancelled'; before?: readonly OrderItem[] },
  screen: StationFilter,
  stationsOn: boolean,
  categoryOf: CategoryOf,
  order: readonly string[] = [],
): KotSlip[] {
  const { ticket, kind, before } = change;
  const slips = (t: KitchenTicket) => slipsFor(t, screen, stationsOn, categoryOf, order);
  if (kind === 'cancelled') {
    return slips(before ? { ...ticket, items: [...before] } : ticket).map((slip) => ({
      ...slip,
      kind: 'cancelled' as const,
    }));
  }
  if (!before) return slips(ticket).map((slip) => ({ ...slip, kind: 'changed' as const }));
  const was = slips({ ...ticket, items: [...before] });
  const now = slips(ticket);
  const stations = [...new Set([...was, ...now].map((slip) => slip.station))];
  return stations.flatMap((station): KotSlip[] => {
    const old = was.find((slip) => slip.station === station)?.ticket.items ?? [];
    const current = now.find((slip) => slip.station === station);
    const { added, removed } = itemChanges(old, current?.ticket.items ?? []);
    if (added.length === 0 && removed.length === 0) return [];
    if (!current || current.ticket.items.every((item) => item.quantity <= 0)) {
      return [{ ticket: { ...ticket, items: [...old] }, station, kind: 'cancelled' }];
    }
    return [{ ...current, kind: 'changed', added, removed }];
  });
}

/**
 * A ticket's numbers as the kitchen calls them ("BOT 11"): at one station its own; on All
 * stations or the Pass every station's, in the branch's order. `nameOf` gives a station's
 * ticket name (KOT, BOT…). None for a round sent before tickets were numbered.
 */
export function ticketLabels(
  ticket: Pick<KitchenTicket, 'tickets'>,
  screen: StationFilter,
  stationsOn: boolean,
  nameOf: (station: string) => string,
  order: readonly string[] = [],
): string[] {
  const numbers = ticket.tickets ?? {};
  const label = (station: string) =>
    numbers[station] === undefined ? [] : [`${nameOf(station)} ${String(numbers[station])}`];
  if (!stationsOn) return label(MAIN_KITCHEN);
  if (screen !== 'all' && screen !== PASS_STATION) return label(screen);
  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return Object.keys(numbers)
    .sort((a, b) => rank(a) - rank(b))
    .flatMap(label);
}

/**
 * New tickets completely hidden by a station filter, regardless of the order-type or search
 * filters. Mixed-station tickets remain visible and show their other-station items on the card.
 */
export function newTicketsOutsideStation(
  tickets: readonly KitchenTicket[],
  station: StationFilter,
  categoryOf: CategoryOf,
): number {
  if (station === 'all' || station === PASS_STATION) return 0;
  return tickets.filter(
    (ticket) => ticket.stage === 'new' && stationItems(ticket, station, categoryOf).length === 0,
  ).length;
}

/** The order number ("A105" or "105"), the guest's name, the table number or a dish. */
function matchesQuery(ticket: KitchenTicket, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    ticket.orderId.toLowerCase().includes(q) ||
    (ticket.token !== undefined && String(ticket.token) === q.replace(/^#/, '')) ||
    ticket.customerName.toLowerCase().includes(q) ||
    (ticket.table !== undefined && String(ticket.table) === q) ||
    ticket.items.some((item) => item.name.toLowerCase().includes(q))
  );
}

const inMode = (ticket: KitchenTicket, mode: ModeFilter) => mode === 'all' || ticket.mode === mode;

/** The tickets on the board (new, cooking, ready) within the filters, oldest first. */
export function boardTickets(
  tickets: readonly KitchenTicket[],
  { mode, station, query }: TicketFilters,
  categoryOf: CategoryOf,
  /** With the time: tickets cancelled in the last few minutes too (the kitchen must stop). */
  now?: Date,
): KitchenTicket[] {
  return tickets.filter(
    (ticket) =>
      (isOnBoard(ticket.stage) || (now !== undefined && justCancelled(ticket, now))) &&
      inMode(ticket, mode) &&
      matchesQuery(ticket, query) &&
      stationItems(ticket, station, categoryOf).length > 0,
  );
}

/** Tickets in each lane, and New and Cooking as one list (`toCook`, for a narrow screen). */
export function laneTickets(
  tickets: readonly KitchenTicket[],
): Record<KitchenLane | NarrowLane, KitchenTicket[]> {
  // A cancelled ticket stays where the kitchen last saw it, at the top so it's seen first;
  // then rush orders; then the rest, oldest first.
  const lane = (t: KitchenTicket) => (t.stage === 'cancelled' ? t.lastLane : t.stage);
  const rank = (t: KitchenTicket) => (t.stage === 'cancelled' ? 0 : t.rush ? 1 : 2);
  const of = (...lanes: string[]) =>
    tickets.filter((t) => lanes.includes(lane(t))).sort((a, b) => rank(a) - rank(b));
  return {
    new: of('new'),
    cooking: of('cooking'),
    ready: of('ready'),
    toCook: of('new', 'cooking'),
  };
}

/** How long a cancelled ticket stays on the board, and a change is flagged. */
const CANCELLED_SHOW_MS = 5 * MINUTE_MS;
const CHANGED_SHOW_MS = 5 * MINUTE_MS;

/**
 * Cancelled in the last few minutes (CANCELLED_SHOW_MS) and not put away yet (Dismiss): still on
 * the board, to stop.
 */
export const justCancelled = (ticket: KitchenTicket, now: Date) =>
  ticket.stage === 'cancelled' &&
  ticket.dismissedAt === undefined &&
  ticket.cancelledAt !== undefined &&
  now.getTime() - Date.parse(ticket.cancelledAt) < CANCELLED_SHOW_MS;

/** Changed in the last few minutes (CHANGED_SHOW_MS), while it's still to cook or ready. */
export const justChanged = (ticket: KitchenTicket, now: Date) =>
  isOnBoard(ticket.stage) &&
  ticket.changedAt !== undefined &&
  now.getTime() - Date.parse(ticket.changedAt) < CHANGED_SHOW_MS;

/** Board tickets of each order type, within the station and search. */
export function modeCounts(
  tickets: readonly KitchenTicket[],
  filters: Omit<TicketFilters, 'mode'>,
  categoryOf: CategoryOf,
  modes: readonly ModeFilter[],
): Record<ModeFilter, number> {
  const counts = { all: 0, dineIn: 0, takeaway: 0, delivery: 0 };
  for (const mode of modes) {
    counts[mode] = boardTickets(tickets, { ...filters, mode }, categoryOf).length;
  }
  return counts;
}

/* ---------- All day: what's still to cook ---------- */

/** One dish (and size) still to cook across the new and cooking tickets. */
interface AllDayLine {
  key: string;
  dishSlug: string;
  name: string;
  variant?: string;
  veg: boolean;
  quantity: number;
  /** Tickets it's on. */
  tickets: number;
}

export interface AllDayGroup {
  /** The menu category (station); undefined for dishes no longer on the menu. */
  categoryId: CategoryId | undefined;
  lines: AllDayLine[];
  quantity: number;
}

/**
 * The "all day" counts: every dish still to cook (new and cooking tickets), added up by dish and
 * size, grouped by station in the menu's category order, most first.
 */
export function allDay(
  tickets: readonly KitchenTicket[],
  categoryOf: CategoryOf,
  categoryOrder: readonly CategoryId[],
): AllDayGroup[] {
  const lines = new Map<string, AllDayLine & { categoryId: CategoryId | undefined }>();
  for (const ticket of tickets) {
    if (ticket.stage !== 'new' && ticket.stage !== 'cooking') continue;
    for (const item of ticket.items) {
      const key = `${item.dishSlug}|${item.variant ?? ''}`;
      const line = lines.get(key);
      if (line) {
        line.quantity += item.quantity;
        line.tickets += 1;
      } else {
        lines.set(key, {
          key,
          dishSlug: item.dishSlug,
          name: item.name,
          ...(item.variant ? { variant: item.variant } : {}),
          veg: item.veg,
          quantity: item.quantity,
          tickets: 1,
          categoryId: categoryOf(item),
        });
      }
    }
  }
  const rank = (id: CategoryId | undefined) => {
    const i = id === undefined ? -1 : categoryOrder.indexOf(id);
    return i === -1 ? categoryOrder.length : i;
  };
  const groups = new Map<CategoryId | undefined, AllDayGroup>();
  for (const { categoryId, ...line } of lines.values()) {
    const group = groups.get(categoryId) ?? { categoryId, lines: [], quantity: 0 };
    group.lines.push(line);
    group.quantity += line.quantity;
    groups.set(categoryId, group);
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      lines: g.lines.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => rank(a.categoryId) - rank(b.categoryId));
}

/* ---------- The board's numbers ---------- */

export interface BoardStats {
  new: number;
  cooking: number;
  ready: number;
  /** New and cooking tickets past their due time. */
  late: number;
  /** Items still to cook. */
  itemsToCook: number;
  /** Minutes from order to ready, on average, over today's tickets the kitchen finished. */
  averageMinutes: number | null;
}

/** Minutes from placing to ready, for tickets that have been ready. */
export const ticketMinutes = (ticket: KitchenTicket): number | null =>
  ticket.readyAt
    ? Math.max(
        0,
        Math.round((Date.parse(ticket.readyAt) - Date.parse(ticket.placedAt)) / MINUTE_MS),
      )
    : null;

/** The average of the numbers, rounded; null without any. */
export const average = (values: readonly number[]): number | null =>
  values.length > 0 ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;

export function boardStats(tickets: readonly KitchenTicket[], now: Date): BoardStats {
  const open = tickets.filter((t) => t.stage === 'new' || t.stage === 'cooking');
  const finished = tickets
    .filter((t) => t.stage === 'ready' || t.stage === 'done')
    .map(ticketMinutes)
    .filter((m): m is number => m !== null);
  return {
    new: tickets.filter((t) => t.stage === 'new').length,
    cooking: tickets.filter((t) => t.stage === 'cooking').length,
    ready: tickets.filter((t) => t.stage === 'ready').length,
    late: open.filter((t) => ticketUrgency(t, now) === 'late').length,
    itemsToCook: open.reduce((n, t) => n + t.itemCount, 0),
    averageMinutes: average(finished),
  };
}

/* ---------- Optimistic update ---------- */

const PART_RANK = { new: 0, cooking: 1, ready: 2 } as const;
const partTarget = (step: KitchenStep) =>
  step === 'received' ? 'new' : step === 'preparing' ? 'cooking' : 'ready';

/**
 * Station parts after a step (as the server moves them): forward raises the parts behind it,
 * back lowers those ahead; one station's only with `station`; parts a waiter took stay.
 */
function stepParts(
  parts: readonly RoundStationPart[],
  step: KitchenStep,
  back: boolean,
  station?: string,
): RoundStationPart[] {
  const target = partTarget(step);
  return parts.map((part) => {
    if (part.status === 'handedOver' || (station !== undefined && part.id !== station)) return part;
    const rank = PART_RANK[part.status];
    const goal = PART_RANK[target];
    if (back ? rank <= goal : step === 'received' || rank >= goal) return part;
    const { readyAt: _readyAt, ...rest } = part;
    return target === 'ready' ? { ...part, status: target } : { ...rest, status: target };
  });
}

/** The round's status from its parts: ready once every one is, cooking once one has started. */
function statusFromParts(
  parts: readonly RoundStationPart[],
  current: OrderStatus,
  mode: OrderMode,
): OrderStatus {
  if (parts.every((p) => p.status === 'handedOver')) return current;
  if (parts.every((p) => p.status === 'ready' || p.status === 'handedOver')) {
    return statusAfter('ready', mode);
  }
  return parts.some((p) => p.status !== 'new') ? 'preparing' : 'received';
}

/**
 * The orders with one round moved on by the kitchen (or back, a recall), as the board shows it
 * before the server answers (the poll that follows brings the server's version). With `station`
 * only that station's part moves and the round follows its parts.
 */
export function withKitchenStep(
  orders: readonly Order[],
  orderId: string,
  round: number,
  step: KitchenStep,
  station?: string,
  back = false,
): Order[] {
  return orders.map((order) => {
    if (order.id !== orderId) return order;
    if (!order.rounds)
      return round === 1 ? { ...order, status: statusAfter(step, order.mode) } : order;
    let moved: OrderStatus | undefined;
    const rounds = order.rounds.map((r) => {
      if (r.number !== round) return r;
      if (!r.stations) {
        moved = statusAfter(step, order.mode);
        return { ...r, status: moved };
      }
      const stations = stepParts(r.stations, step, back, station);
      moved =
        station === undefined
          ? statusAfter(step, order.mode)
          : statusFromParts(stations, r.status, order.mode);
      return { ...r, status: moved, stations };
    });
    const latest = rounds.filter((r) => r.status !== 'cancelled').at(-1);
    return {
      ...order,
      rounds,
      status: latest?.number === round && moved ? moved : order.status,
    };
  });
}

/** The orders with one round's item ticked off as plated (or not), before the server answers. */
export function withPlated(
  orders: readonly Order[],
  orderId: string,
  round: number,
  index: number,
  plated: boolean,
): Order[] {
  const tick = (items: OrderItem[]) =>
    items.map((item, i) => (i === index ? { ...item, plated } : item));
  return orders.map((order) => {
    if (order.id !== orderId) return order;
    if (!order.rounds) return round === 1 ? { ...order, items: tick(order.items) } : order;
    return {
      ...order,
      rounds: order.rounds.map((r) => (r.number === round ? { ...r, items: tick(r.items) } : r)),
    };
  });
}

/** A cancelled round put away (Dismiss): shown so at once, before the server answers. */
export function withDismissed(
  orders: readonly Order[],
  orderId: string,
  round: number,
  at: string,
): Order[] {
  return orders.map((order) =>
    order.id === orderId && order.rounds
      ? {
          ...order,
          rounds: order.rounds.map((r) => (r.number === round ? { ...r, dismissedAt: at } : r)),
        }
      : order,
  );
}

/** Whole minutes a ticket has waited (what its timer shows: "12 min"); 0 before the first. */
export const elapsedMinutes = (ms: number): number => Math.max(0, Math.floor(ms / MINUTE_MS));

/** A dish the kitchen is done with: ticked off as plated, or none of it left to make. */
export const itemDone = (item: Pick<OrderItem, 'plated' | 'quantity' | 'unavailable'>) =>
  item.plated === true || (item.unavailable ?? 0) >= item.quantity;

/** How far along one station is on a ticket: its dishes done, of all its dishes. */
export interface StationProgress {
  /** The station (a menu category); undefined for a dish no longer on the menu. */
  station: string | undefined;
  done: number;
  total: number;
}

/**
 * Each station's dishes on the ticket, done and in all, in the order they first appear. With
 * Preparation stations, a station that marked its part ready has all its dishes done.
 */
export function stationProgress(
  ticket: Pick<KitchenTicket, 'items' | 'parts'>,
  categoryOf: CategoryOf,
): StationProgress[] {
  const progress: StationProgress[] = [];
  for (const item of ticket.items) {
    const station = categoryOf(item);
    let row = progress.find((p) => p.station === station);
    if (!row) {
      row = { station, done: 0, total: 0 };
      progress.push(row);
    }
    row.total += 1;
    if (itemDone(item)) row.done += 1;
  }
  return progress.map((row) => {
    const part = ticket.parts?.find((p) => p.id === row.station);
    return part && (part.status === 'ready' || part.status === 'handedOver')
      ? { ...row, done: row.total }
      : row;
  });
}

/** Every dish on the ticket is done: it can go to the pass. */
export const allDishesDone = (ticket: Pick<KitchenTicket, 'items'>) =>
  ticket.items.length > 0 && ticket.items.every(itemDone);

/** The places on the ticket of the station's dishes still to finish ("My dishes done"). */
export function stationDishesLeft(
  ticket: Pick<KitchenTicket, 'items'>,
  station: StationFilter,
  categoryOf: CategoryOf,
): number[] {
  const shown = stationItems(ticket, station, categoryOf);
  return ticket.items.flatMap((item, index) =>
    shown.includes(item) && !itemDone(item) ? [index] : [],
  );
}
