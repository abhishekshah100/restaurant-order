import type {
  ItemStatusCode,
  OrderStatusCode,
  PaymentSettlement,
  PaymentStatusCode,
  RefundReasonCode,
} from '@/config/masters';
import type { BillLineKey, OrderMode } from './branch';
import type { LineConfig } from './cart';
import type { Price } from './menu';
import type { AppliedOffer, OrderDiscount, PromoTerms } from './promotion';

/** A charge on a bill: the service charge or a tax, in minor units (paise). */
export interface ChargeLine {
  id: string;
  labelKey: BillLineKey;
  /** Fills the label's {rate}: "2.5" for 250 basis points. */
  vars: { rate: string };
  amountMinor: number;
  /** The line as shown on a split bill (CGST and SGST for GST); they add up to `amountMinor`. */
  parts?: ChargeLine[];
}

/** An order's charges as priced, in minor units (GET /orders/:id › charges). */
export interface OrderCharges {
  /** The service charge (when there was one), then each tax, in the order applied. */
  lines: ChargeLine[];
  /** Signed minor units added to reach the rounding unit. */
  roundOffMinor: number;
  showRoundOff: boolean;
}

/**
 * Where an order has got to. Dine-in: received → preparing → ready → served. Takeaway: …
 * ready (for pickup) → picked up. Delivery: received → preparing → out for delivery → delivered.
 */
export type OrderStatus = OrderStatusCode;

export type ItemStatus = ItemStatusCode;

/** How an order is settled: online, or in person (at the counter, at pickup, cash on delivery). */
export type PaymentMethod = PaymentSettlement;

export type PaymentStatus = PaymentStatusCode;

/** Why staff gave money back on an order that stands (POST …/orders/:id/refund). */
export type RefundReason = RefundReasonCode;

/**
 * One movement of money on an order, as the server recorded it: a payment (online in the app,
 * or taken by staff in person) or a refund. Amounts are major units and positive. The order's
 * `payment` summary is what these add up to.
 */
/** Why staff left part of a bill when they took the rest (₹401 due, ₹400 taken). */
export type WaiveReason = 'noChange' | 'regular' | 'complaint' | 'other';

export interface PaymentTransaction {
  id: string;
  kind: 'payment' | 'refund';
  amount: Price;
  /** Paid in the app (through the payment partner) or to staff in person. */
  channel: 'online' | 'inPerson';
  /** The method's id: a checkout or bill method (GET /branches › payments) or a way to pay staff ("cash"). */
  method: string;
  /** ISO timestamp. */
  at: string;
  /** The staff member who took the payment or gave the refund. */
  by?: string;
  /** The payment partner's reference. */
  transactionRef?: string;
  /** In person: a tip on top of `amount` (not part of the bill). */
  tip?: Price;
  /** In person: what staff left off the bill to settle it (not money received), and why. */
  waived?: Price;
  waiveReason?: WaiveReason;
  /** Refunds: why (staff refunds), and whether the money has reached the guest yet. */
  reason?: RefundReason | 'cancelled' | 'changed';
  note?: string;
  status?: 'started' | 'done';
  /**
   * In person: photos staff took as proof (a UPI screen, a card slip), by key. Private: read
   * with the admin's token (api › paymentProof).
   */
  proofs?: string[];
  /**
   * Staff refunds: the dishes it's for (round, its line's position from 0, how many) and each
   * one's part of the amount. Missing when it names none (goodwill, or given before dishes
   * were recorded).
   */
  items?: RefundedItem[];
}

/** A dish a staff refund was for. */
export interface RefundedItem {
  round: number;
  position: number;
  name: string;
  variant?: string;
  quantity: number;
  amount: Price;
}

export interface OrderItem {
  dishSlug: string;
  name: string;
  veg: boolean;
  /** Ticked off as plated in the kitchen (every kitchen screen shows it). */
  plated?: boolean;
  /**
   * Staff only, with Preparation stations: the station it's made at (its id, "bar") when not
   * the main kitchen. Set when the round was sent; menu changes don't move it.
   */
  station?: string;
  /** What's still being made: 0 when the kitchen couldn't make any of it. */
  quantity: number;
  /** How many the kitchen couldn't make (sold out): off the bill, shown struck through. */
  unavailable?: number;
  /** ISO: when the kitchen last marked some of it run out. */
  unavailableAt?: string;
  /** Staff only: who marked it run out, and their note to the waiters. */
  unavailableBy?: string;
  unavailableNote?: string;
  /** Variant label, e.g. "Full". */
  variant?: string;
  /** Detail lines, e.g. ["Full · 10 pcs · Medium spicy", "+ Extra mint chutney (free)"]. */
  details: string[];
  note?: string;
  unitPrice: Price;
  status?: ItemStatus;
  /**
   * What was chosen (size, choices, add-ons, removals, instructions, note), so it can be
   * ordered again or changed exactly. Missing on orders from before it was recorded.
   */
  config?: LineConfig;
  /**
   * The automatic offer (e.g. happy hour) on this item when it was ordered: what it took off.
   * `unitPrice` stays the menu price.
   */
  offer?: AppliedOffer;
}

export interface OrderEvent {
  status: OrderStatus;
  /** Display time, e.g. "7:42 PM". */
  time: string;
  /** ISO: when it happened, for sorting and timing (the kitchen's activity). Missing on the drawn history. */
  at?: string;
  note?: string;
}

/** Who did something to an order, and when. */
export interface StaffMark {
  /** ISO timestamp. */
  at: string;
  /** The staff member's name. */
  by: string;
}

/**
 * What the kitchen marked on a round (PATCH /admin/branches/:branchId/orders/:id/rounds/:round/status):
 * when it started cooking and when it had it ready (handed to the rider, for delivery), and who.
 * Missing until the kitchen marks it; the mock kitchen's own timing applies until then.
 */
export interface KitchenMarks {
  started?: StaffMark;
  ready?: StaffMark;
}

/** What a delivery address is saved as. */
export type AddressLabel = 'home' | 'work' | 'other';

/** Where a delivery goes. The guest's name and number are the order's. */
export interface DeliveryAddress {
  /** House, street: "12 Lake Road, Flat 3B". */
  line: string;
  /** One of the branch's delivery areas: "Lazimpat". */
  area: string;
  landmark?: string;
  /** For the rider: "Ring the bell twice". */
  instructions?: string;
  label: AddressLabel;
}

/** A takeaway order's collection time. */
export interface PickupDetails {
  /** Chosen "as soon as possible" rather than a slot. */
  asap: boolean;
  /** ISO: when it's ready to collect. */
  at: string;
}

/** The rider bringing a delivery (once it's out). */
export interface Rider {
  name: string;
  /** Masked for privacy, as shown: "98••• ••321". */
  phone: string;
  /** A tel: link to a masked relay number. */
  callHref: string;
}

/** A delivery order's address, zone, fee and timing. */
interface DeliveryDetails {
  address: DeliveryAddress;
  zoneId: string;
  zoneName: string;
  /** The fee charged (0 when free above the zone's threshold). */
  fee: Price;
  /** ISO: when it's expected at the door. */
  expectedAt: string;
  rider?: Rider;
}

/**
 * One round of a running order: what the guest sent to the kitchen at one time. A dine-in
 * order is a tab that takes more rounds without a new checkout; takeaway and delivery orders
 * have a single round. Each round has its own kitchen status.
 */
export interface OrderRound {
  /** 1, 2, 3… in the order they were placed. */
  number: number;
  /** ISO timestamp. */
  placedAt: string;
  /** Its kitchen status; `cancelled` when the guest took it back. */
  status: OrderStatus;
  items: OrderItem[];
  timeline: OrderEvent[];
  kitchenNote?: string;
  /**
   * ISO: until when the guest can still change or cancel it (GET /branches ›
   * ordering.cancelWindowSeconds after placing), as long as the kitchen hasn't started on it.
   */
  changeableUntil: string;
  /** ISO: when its items were last changed after it was sent (the kitchen flags it). */
  changedAt?: string;
  /** ISO: cancelled, and the kitchen put it away (Dismiss): off every kitchen screen. */
  dismissedAt?: string;
  /**
   * Staff only. ISO: marked made by a manager though the kitchen never moved it (Stock › not
   * made). It keeps its stock: it can't be changed any more, only cancelled.
   */
  madeAt?: string;
  /** Minutes until it's ready, while it's being made. */
  etaMinutes?: number;
  /** Expected ready time, e.g. "7:58 PM". */
  readyBy?: string;
  /** ISO: when staff marked it served (POST /admin/orders/:id/served); the kitchen's own timing applies until then. */
  servedAt?: string;
  /** What the kitchen marked on it (started, ready). */
  kitchen?: KitchenMarks;
  /** The staff member who took it at the table; none when the guest ordered on their phone. */
  takenBy?: string;
  /** Taken back: when, by the guest or the restaurant, why (worded), and (staff) who. */
  cancelled?: RoundCancel;
  /**
   * Staff only, with Preparation stations: each station with dishes in the round and how far
   * its part is. Only when the round goes beyond the main kitchen (or a station stepped it).
   */
  stations?: RoundStationPart[];
  /**
   * Staff only (backend): its ticket number at each station it was sent to, by station id
   * (`{ kitchen: 23, bar: 11 }` → "KOT 23", "BOT 11"), from 1 each day per station.
   */
  tickets?: Record<string, number>;
  /**
   * Staff only (backend), with `tickets`: each station's slip for printing, its version now and
   * the version a device printed (ISO; null: never). A slip prints once per version.
   */
  printing?: Record<string, TicketPrinting>;
}

/** A station's slip for printing: its version (placed, changed or cancelled at) and printed. */
export interface TicketPrinting {
  version: string;
  printed: string | null;
  /** No device printed it by itself, but someone did with a tap. */
  byHand?: true;
}

/** A station's part of a round: its own New, Cooking, Ready, then handed over to a waiter. */
export interface RoundStationPart {
  /** The station's id ("bar"); the main kitchen's is "kitchen". */
  id: string;
  /** Its name, once it has stepped its part (the stations list has every name). */
  name?: string;
  status: 'new' | 'cooking' | 'ready' | 'handedOver';
  /** ISO: when it was ready. */
  readyAt?: string;
}

/** A round taken back. Older rounds have only `at`. */
interface RoundCancel {
  at: string;
  who?: 'guest' | 'restaurant';
  /** The restaurant's reason, as staff read it ("An item ran out in the kitchen"). */
  reason?: string;
  /** Staff only: the member of staff who did it. */
  by?: string;
}

/** The guests' note at a table, as staff read it on an order. */
interface TableNoteBrief {
  text?: string;
  tags: string[];
}

/** A business customer's details for the order's tax invoice (their GSTIN or PAN). */
interface OrderBuyer {
  name: string;
  taxId?: string;
  address?: string;
}

/**
 * The order's tax invoice, once it's paid in full (the server's: none in the mock). What a
 * printed bill or PDF adds to the order: the number, the dates (in Nepal also the Nepali date),
 * the registered seller, place of supply and buyer; how many times it was printed (more than 0:
 * the next print is a copy); any credit notes.
 */
export interface OrderInvoice {
  id: string;
  number: string;
  /** "gst" (Tax invoice), "vat", "billOfSupply", "bill". */
  titleKey: string;
  issuedAt: string;
  date: { ad: string; bs?: string };
  seller: { name: string; taxId?: string; sacCode?: string; fssai?: string };
  placeOfSupply?: { code: string; name: string };
  buyer: OrderBuyer & { business?: true };
  prints: number;
  creditNotes?: { id: string; number: string; total: number; issuedAt: string }[];
}

export interface Order {
  /** "BLR-001": the branch's prefix and number ("A105" on orders from before prefixes). */
  id: string;
  /** The day's token at the branch ("#12"), from 1 every day; none on older orders. */
  token?: number;
  /** The branch it was placed at (GET /branches). */
  branchId: string;
  /** Dine-in, takeaway or delivery. */
  mode: OrderMode;
  /** Dine-in only: the table it's served at. */
  table?: number;
  /** Takeaway only. */
  pickup?: PickupDetails;
  /** Delivery only. */
  delivery?: DeliveryDetails;
  customerName: string;
  /** Staff only: the customer's mobile (national digits) on a takeaway or delivery order. */
  customerPhone?: string;
  /** A phone order: staff took this takeaway or delivery for a customer who called. */
  byPhone?: true;
  /** Staff only: a sale at the counter (a takeaway nobody phoned in, no number on it; ADR-132). */
  counter?: true;
  /**
   * Staff only: a guest's takeaway or delivery whose number no real code confirmed (before
   * texts start): shown as "Number not confirmed".
   */
  phoneUnconfirmed?: true;
  /** Drawn history only: "you" marks this device's past visits on My orders. Ownership on bills uses `sessionId` (lib/orders › isOwnOrder). */
  placedBy: 'you' | 'other';
  /** The guest session that placed it; missing on orders from before sessions. */
  sessionId?: string;
  /** ISO timestamp. */
  placedAt: string;
  status: OrderStatus;
  items: OrderItem[];
  /** Items at menu prices, before discounts. */
  itemTotal: Price;
  /** False when it was billed without tax (the branch didn't charge it then); absent otherwise. */
  taxCharged?: false;
  /**
   * Its charges as priced (the service charge, each tax, the round off), so the bill reads the
   * same after the branch's taxes change. Absent on older orders: worked out from today's taxes.
   */
  charges?: OrderCharges;
  /** A waiter marked it rush (a VIP, a guest in a hurry): first in the kitchen's lanes. */
  rush?: boolean;
  /**
   * Staff only: a delivery that only looks delivered because its expected time passed (nobody
   * recorded it handed over) and is unpaid, say refused at the door: it can still be cancelled.
   */
  deliveredByClock?: true;
  /** Final rounded amount. */
  total: Price;
  /**
   * The promo code on the order. On a running dine-in order it covers the whole tab: its
   * discount is worked out again over every round.
   */
  promoCode?: string;
  /** What the code gave when the order was placed; absent on orders from before it was kept. */
  promoTerms?: PromoTerms;
  /** The discounts on `total`: automatic offers, then the promo code. */
  discounts?: OrderDiscount[];
  payment: {
    method: PaymentMethod;
    status: PaymentStatus;
    /** How it was paid, e.g. "UPI", "eSewa". */
    detail?: string;
    transactionRef?: string;
    refundAmount?: Price;
    /** Every payment and refund on the order, oldest first. Missing on orders from before it was recorded. */
    transactions?: PaymentTransaction[];
    /**
     * A running order paid in part: what has been paid so far (online). Missing: all of
     * `total` when the status is paid, nothing otherwise.
     */
    paid?: Price;
  };
  /**
   * The rounds sent to the kitchen, oldest first (orders placed through the server). `items`
   * and `total` are those of every round not cancelled, and the status, timeline and ETA are
   * the latest such round's. Missing on the drawn history.
   */
  rounds?: OrderRound[];
  /** Who cancelled it: the guest (within the change window) or the restaurant. */
  cancelledBy?: 'guest' | 'restaurant';
  timeline: OrderEvent[];
  /** e.g. "18–22 min". */
  estimate?: string;
  /** Minutes until the food is ready, while it's being made. */
  etaMinutes?: number;
  /** Expected ready time, e.g. "7:58 PM". */
  readyBy?: string;
  cancelReason?: string;
  kitchenNote?: string;
  /** Staff only, dine-in still open: the guests' note at the table (an allergy for the kitchen). */
  tableNote?: TableNoteBrief;
  /** Set by the server on a read: true while the kitchen is still updating the order (poll it). */
  live?: boolean;
  /** Its tax invoice, once paid in full (staff and whoever placed it). */
  invoice?: OrderInvoice;
  /** A business customer's details for the invoice, before it's issued. */
  buyer?: OrderBuyer;
  /**
   * ISO: when staff marked it served or handed over (POST /admin/orders/:id/served). Orders with
   * rounds record it on each round instead.
   */
  servedAt?: string;
  /** What the kitchen marked on it; orders with rounds record it on each round instead. */
  kitchen?: KitchenMarks;
}

/** A time on a day relative to today in the branch's local time, for mock data only. */
export interface RelativeTime {
  /** 0 = today, 1 = yesterday… */
  daysAgo: number;
  /** 24-hour "HH:MM", e.g. "19:42". */
  time: string;
}

/**
 * An order as GET /orders sends it. A real backend sends `placedAt`. The dummy JSON can't
 * date its drawn "today" orders, so those send `placedAt: null` and `placedRelative`
 * instead; src/api/adapters turns either into an `Order`.
 */
type ApiOrderFields = Omit<Order, 'mode' | 'placedAt'> & {
  /** Orders from before order modes have none: they were dine-in. */
  mode?: OrderMode;
};
export type ApiOrder =
  | (ApiOrderFields & { placedAt: string; placedRelative?: undefined })
  | (ApiOrderFields & { placedAt: null; placedRelative: RelativeTime });

/** GET /orders. */
export interface OrdersResponse {
  /** Orders already on the restaurant's books for this guest and table. */
  history: ApiOrder[];
  /**
   * Riders by branch id, who take delivery orders (the mock server assigns one; a real backend
   * dispatches them). Their numbers are masked, and calls go through a relay line.
   */
  riders: Record<string, Rider[]>;
}

/** GET /orders after the adapter: every order has a real `placedAt`. */
export interface OrderHistory {
  history: Order[];
}
