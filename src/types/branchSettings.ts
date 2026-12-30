import type {
  AtTableMethodKey,
  BillLineKey,
  BillMethodKey,
  BranchImage,
  HelpFaq,
  SocialLinks,
  CheckoutMethodKey,
  CountryCode,
  DeliveryMode,
  OpeningSchedule,
  OrderMode,
  PaymentMethodId,
  PaymentOption,
  TakeawayMode,
  TaxLine,
} from './branch';

/*
 * A branch's settings as staff edit them (Settings), one section per page. GET /branches
 * carries the same data in the shape guests' screens read; these are the parts staff change.
 */

/** Settings › Branch details: who and where the branch is. */
export interface BranchDetails {
  /** "The Olive Table — Thamel". */
  name: string;
  /** "Thamel": how staff and guests tell branches apart. */
  shortName: string;
  city: string;
  address: string;
  /** International form: "+9779852024631". */
  phone: string;
  /** The guest Wi-Fi's name (the offline screen); empty when there's none. */
  wifiName: string;
  /** Where the tables are, told on the welcome screen: "Ground floor · Garden side". */
  /**
   * The country (config/masters › COUNTRY_CODES). Moving a branch to another country gives it
   * that country's phone rules, taxes and payment methods (config/regions).
   */
  country: CountryCode;
  /** IANA time zone: "today" and every time shown are in it. */
  timezone: string;
  /** How numbers, money and times are written (config/masters › LOCALES). */
  locale: string;
  /** ISO 4217 code (config/masters › CURRENCIES). Menu prices keep their numbers. */
  currency: string;
  /**
   * The calendar dates are shown in: `bs` (Nepali) only in a country that has it
   * (config/masters › COUNTRY_DEFAULTS), else `ad`. Left out (an older server): English dates.
   */
  calendar?: 'ad' | 'bs';
  /**
   * Orders are numbered "BLR-001": one to five capital letters, then a number counting up from
   * `orderStart` (a new prefix starts there again; a lower start never reuses a number). The
   * server sends both; a new branch left without them takes its short name's letters, from 1.
   */
  orderPrefix?: string;
  orderStart?: number;
  /**
   * The restaurant's photo, shown in the staff branch picker and to guests choosing an outlet
   * (POST …/settings/image first). null: none (the picker shows the short name's initial). Left
   * out (a new branch, an older client): the branch keeps the one it has.
   */
  image?: BranchImage | null;
  /**
   * The restaurant's tagline, one line under its brand on the guest welcome and start screens:
   * shared by every branch; empty: none shown. Left out (a new branch): kept as it is.
   */
  tagline?: string;
}

/**
 * Settings › Ways to order: the ways guests can order at the branch (at least one), and whether they
 * may change or cancel an order for a short while after placing it (off: only staff can).
 */
export type ServicesSettings = Record<OrderMode, boolean> & {
  guestChanges: boolean;
  /** A freed table needs cleaning (Mark clean) before it shows as free again. */
  cleanTables: boolean;
};

/** A tax line as staff edit it: its rate and what it's charged on (its name is the region's). */
export interface TaxLineSettings {
  id: string;
  labelKey: BillLineKey;
  rateBp: number;
  base: TaxLine['base'];
  /** Shown as these parts on the bill (CGST + SGST), each an equal share of the rate. */
  parts?: { id: string; labelKey: BillLineKey }[];
}

/** Settings › Tax & service charge. Rates are in basis points: 250 = 2.5%. */
export interface TaxSettings {
  /**
   * Whether the branch charges its taxes (registered for GST or VAT). Off, bills have no tax
   * lines; the rates below are kept for switching it back on.
   */
  enabled: boolean;
  /** The GSTIN (India) or PAN (Nepal) printed on bills; empty when there's none. */
  taxId: string;
  /** The registered business name on tax invoices; empty: the branch's name. (Server only.) */
  legalName?: string;
  /** India: the SAC code on invoices; empty: 996331, restaurant service. (Server only.) */
  sacCode?: string;
  /** India: the FSSAI licence number on invoices. (Server only.) */
  fssai?: string;
  /** What invoice numbers start with (1–5 capitals); empty: the order prefix. (Server only.) */
  invoicePrefix?: string;
  /** The service charge on the item total, or null for none. */
  serviceChargeBp: number | null;
  lines: TaxLineSettings[];
  /** Discounts come off before the service charge and taxes are worked out. */
  discountBeforeTax: boolean;
  /** The total is rounded to a whole currency unit (with a round-off line). */
  roundTotal: boolean;
}

/** Where guests choose how to pay. */
export type PaymentChannel = 'checkout' | 'bill' | 'takeaway' | 'delivery';

export const PAYMENT_CHANNELS: readonly PaymentChannel[] = [
  'checkout',
  'bill',
  'takeaway',
  'delivery',
];

/** The methods a screen offers, in the order shown, and the one marked "Fastest". */
export interface PaymentChannelSettings {
  methods: PaymentMethodId[];
  recommended: PaymentMethodId | null;
}

/** Settings › Ways to pay. */
export interface PaymentSettings {
  /** Dine-in checkout. */
  checkout: PaymentChannelSettings;
  /** Pay my bill, in the app (online methods only). */
  bill: PaymentChannelSettings;
  takeaway: PaymentChannelSettings;
  delivery: PaymentChannelSettings;
  /** How the printed bill can be paid at the table, in the order they're named. */
  atTable: AtTableMethodKey[];
}

/** Settings › Delivery zones: everything about delivery but its payment methods. */
export type DeliverySettings = Omit<DeliveryMode, 'payments'>;

/** Settings › Pickup: everything about takeaway but its payment methods. */
export type PickupSettings = Omit<TakeawayMode, 'payments'>;

/**
 * Settings › Guest info: the guests' Help page. Wi-Fi name (also in the details) and password
 * (only seated guests see it), the brand's social links (shared by every branch), and the
 * branch's questions and answers. Empty: not shown.
 */
export interface HelpSettings {
  wifiName: string;
  wifiPassword: string;
  social: SocialLinks;
  faqs: HelpFaq[];
}

/**
 * Settings › Proof photos: payment, deposit and supplier-invoice photos deleted for good this many
 * days after they were taken (the app offers 90), or kept (null). The restaurant's, shared by its
 * branches; only the owner (`branches.manage`) changes it.
 */
interface PhotoSettings {
  deleteProofsAfterDays: number | null;
}

/**
 * Settings › Payment QR codes: the branch's QR for a way to pay staff by scanning, one a method,
 * with a line under it (who it pays; empty: none).
 */
export interface PaymentQr {
  method: AtTableMethodKey;
  image: BranchImage;
  note: string;
}

export interface BranchSettings {
  details: BranchDetails;
  photos: PhotoSettings;
  help: HelpSettings;
  services: ServicesSettings;
  hours: OpeningSchedule;
  tax: TaxSettings;
  payments: PaymentSettings;
  paymentQrs: PaymentQr[];
  delivery: DeliverySettings;
  pickup: PickupSettings;
}

export type BranchSettingsSection = keyof BranchSettings;

/** The payment methods a branch's region can offer on each screen (its labels included). */
export interface PaymentChoices {
  checkout: PaymentOption<CheckoutMethodKey>[];
  bill: PaymentOption<BillMethodKey>[];
  takeaway: PaymentOption<CheckoutMethodKey>[];
  delivery: PaymentOption<CheckoutMethodKey>[];
  atTable: AtTableMethodKey[];
  /** The ways to pay staff that can have a QR (Settings › Payment QR codes). */
  qr: AtTableMethodKey[];
}

/**
 * Another branch of the restaurant (removed ones too: their invoices keep their numbers) and
 * the prefixes it uses: on its order codes, and on its invoices (its invoice prefix, else its
 * order prefix). A prefix already on its invoices or credit notes from before a change comes as
 * one more, with an empty `orderPrefix`. ADR-097.
 */
export interface TakenPrefix {
  branch: string;
  removed: boolean;
  orderPrefix: string;
  invoicePrefix: string;
}

/** What the settings pages may choose from. */
export interface BranchSettingsChoices {
  payments: PaymentChoices;
  /** The prefixes the restaurant's other branches use (the server's: the demo has none). */
  takenPrefixes?: TakenPrefix[];
}
