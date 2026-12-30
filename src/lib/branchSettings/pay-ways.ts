import type { AtTableMethodKey, OrderMode, PaymentMethodId } from '@/types/branch';
import type { PaymentChannel, PaymentChoices, PaymentSettings } from '@/types/branchSettings';
import { isOnlineMethod, isPaymentMethodId } from '../payments';

/*
 * Ways to pay as a restaurant thinks of them (Settings › Ways to pay): eSewa is one way, though
 * guests meet it on four screens and staff take it at the table; paying in person — at the
 * counter, on pickup, to the rider, in cash at the table — is another. One switch turns a way on
 * or off on every screen it can be on; the screens' own lists stay what's saved.
 */

/** A screen guests pay on, or what staff take at the table for the printed bill. */
export type PayScreen = PaymentChannel | 'atTable';

const SCREENS: Record<OrderMode, readonly PayScreen[]> = {
  dineIn: ['checkout', 'bill', 'atTable'],
  takeaway: ['takeaway'],
  delivery: ['delivery'],
};

/** The screens orders of these kinds are paid on. */
export const payScreens = (modes: readonly OrderMode[]): PayScreen[] =>
  modes.flatMap((mode) => SCREENS[mode]);

/** Those guests pay on themselves. */
export const isPaymentChannel = (screen: PayScreen): screen is PaymentChannel =>
  screen !== 'atTable';

/** A way to pay: an online method, or `cash` for paying in person. */
export type PayWayId = AtTableMethodKey | 'online';

type MethodId = PaymentMethodId | AtTableMethodKey;

const wayOf = (id: MethodId): PayWayId =>
  isPaymentMethodId(id) && !isOnlineMethod(id) ? 'cash' : (id as PayWayId);

/** What a screen can offer, in the country's order. */
const offerable = (choices: PaymentChoices, screen: PayScreen): MethodId[] =>
  isPaymentChannel(screen) ? choices[screen].map((c) => c.id) : choices.atTable;

/** What a screen offers, in the order shown. */
const offered = (value: PaymentSettings, screen: PayScreen): MethodId[] =>
  isPaymentChannel(screen) ? value[screen].methods : value.atTable;

export interface PayWay {
  id: PayWayId;
  /** The screens it can be on, of those asked about. */
  screens: PayScreen[];
  /** The screens it's on. */
  on: PayScreen[];
}

/** The ways to pay on these screens in the country's order, in person last. */
export function payWays(
  value: PaymentSettings,
  choices: PaymentChoices,
  screens: readonly PayScreen[],
): PayWay[] {
  const ways = new Map<PayWayId, PayWay>();
  for (const screen of screens) {
    for (const id of offerable(choices, screen)) {
      const way = ways.get(wayOf(id)) ?? { id: wayOf(id), screens: [], on: [] };
      ways.set(way.id, way);
      way.screens.push(screen);
      if (offered(value, screen).includes(id)) way.on.push(screen);
    }
  }
  const all = [...ways.values()];
  return [...all.filter((w) => w.id !== 'cash'), ...all.filter((w) => w.id === 'cash')];
}

/**
 * `list` with `id` in it: where `order` (as saved, else the country's) has it among those already
 * there; what's there keeps its places.
 */
function placed<T>(list: readonly T[], id: T, order: readonly T[]): T[] {
  if (list.includes(id)) return [...list];
  const after = new Set(order.slice(order.indexOf(id) + 1));
  const at = list.findIndex((other) => after.has(other));
  return at < 0 ? [...list, id] : [...list.slice(0, at), id, ...list.slice(at)];
}

/**
 * The settings with a way on wherever these screens can have it, or off on all of them. On, it
 * takes the place it had as `saved` on each screen, and its "Fastest" mark if nothing has it now.
 */
export function withPayWay(
  value: PaymentSettings,
  way: PayWayId,
  on: boolean,
  choices: PaymentChoices,
  screens: readonly PayScreen[],
  saved: PaymentSettings,
): PaymentSettings {
  const isMine = (id: MethodId | null) => id !== null && wayOf(id) === way;
  const changed = <T extends MethodId>(list: readonly T[], was: readonly T[], all: readonly T[]) =>
    on
      ? all
          .filter(isMine)
          .reduce<T[]>((now, id) => placed(now, id, was.includes(id) ? was : all), [...list])
      : list.filter((id) => !isMine(id));
  const next = { ...value };
  for (const screen of screens) {
    if (!isPaymentChannel(screen)) {
      next.atTable = changed(value.atTable, saved.atTable, choices.atTable);
      continue;
    }
    const all = choices[screen].map((c) => c.id);
    const { methods, recommended } = value[screen];
    const was = saved[screen].recommended;
    next[screen] = {
      methods: changed(methods, saved[screen].methods, all),
      recommended: on
        ? (recommended ?? (isMine(was) ? was : null))
        : isMine(recommended)
          ? null
          : recommended,
    };
  }
  return next;
}
