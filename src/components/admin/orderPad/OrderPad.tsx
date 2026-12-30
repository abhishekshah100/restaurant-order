'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { ApiError, isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useBranchMenu } from '@/api/adminDashboard';
import { refreshAfter } from '@/api/refreshAfter';
import { useContent } from '@/api/hooks';
import {
  useAddStaffRound,
  useEditStaffRound,
  useTakeCounterSale,
  useTakePhoneOrder,
  useTakeTableOrder,
} from '@/api/mutations';
import { branchPromotionsQuery } from '@/api/queries';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Dialog, Icon, IconButton, PhoneInput } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { cartLineLabels } from '@/hooks/useCartLineLabels';
import { useMinute } from '@/hooks/useOffers';
import { defaultConfig } from '@/lib/cartLine';
import { pricedNow, type CounterResult } from '@/lib/counterSale';
import { deliversTo, orderDetailsFrom, takeBack } from '@/lib/knownGuest';
import {
  billedLines,
  dishDiscounts,
  keepOrderedPrices,
  keptDiscounts,
  type KeptRow,
} from '@/lib/keptPrices';
import { reorderLines } from '@/lib/lifecycle';
import {
  deliveryAreas,
  findZone,
  minimumOrder,
  pickupOptions,
  quoteDelivery,
} from '@/lib/fulfilment';
import {
  addLine,
  emptyPhoneDraft,
  hasErrors,
  lastRoundItems,
  padRequest,
  padTotals,
  phoneDraftErrors,
  phoneRequest,
  pickupToSend,
  plainConfig,
  setQuantity,
  type PhoneDraft,
  type PhoneMode,
} from '@/lib/orderPad';
import { calculateBill, itemTotal } from '@/lib/pricing';
import { activeOffers, applyOffers, offerDiscounts } from '@/lib/promotions';
import { ALREADY_PLACED_MS } from '@/lib/orderKey';
import { isFinished } from '@/lib/orders';
import { lastRound, type TicketJob } from '@/lib/ticketPrinting';
import type { CartLine, LineConfig } from '@/types/cart';
import type { CategoryId, Dish } from '@/types/menu';
import type { Order, OrderRound } from '@/types/order';
import type { AppliedOffer } from '@/types/promotion';
import { KnownGuestCard } from '../guests/KnownGuestCard';
import { useKnownGuest } from '../guests/useKnownGuest';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useTicketPrints } from '../shell/TicketPrints';
import { CounterCheckout } from './CounterCheckout';
import { CounterStrip } from './CounterStrip';
import { PadChoose } from './PadChoose';
import { PadMenu } from './PadMenu';
import { PadReview } from './PadReview';
import { PhoneDetails } from './PhoneDetails';
import { useCounterGive, usePadPrint } from './usePadPrint';
import styles from './OrderPad.module.css';

/**
 * What the pad is for: a new order at the table, more items on one of its orders, or changing
 * the items of an order's round (the kitchen hasn't finished it).
 */
export type PadTarget =
  /** A new bill at the table; `guest` fills in the name (a new order for the same guest). */
  | { kind: 'new'; table: number; guest?: string }
  | {
      kind: 'add';
      table: number;
      /** Its rounds (or items) give "Same again". */
      order: Pick<Order, 'id' | 'customerName'> & Partial<Pick<Order, 'rounds' | 'items'>>;
    }
  | {
      kind: 'edit';
      /** A table order's table; none on a phone order. */
      table?: number;
      /** A phone order's mode, and a delivery's area (its fee and minimum follow it). */
      mode?: PhoneMode;
      area?: string;
      /**
       * Its discounts show on the pad: a dish's stays with its plates, the bill's comes off after.
       * A counter sale has no minimum.
       */
      order: Pick<Order, 'id' | 'customerName'> &
        Partial<Pick<Order, 'discounts' | 'promoCode' | 'counter'>>;
      round: Pick<OrderRound, 'number' | 'items' | 'kitchenNote'>;
    }
  /** A customer called: takeaway or delivery, no table. */
  | { kind: 'phone'; mode: PhoneMode }
  /** A customer at the counter: one sale after another, each paid as it's saved. */
  | { kind: 'counter' };

/** The server's refusals a phone order words itself (the rest: "Couldn't send the order"). */
const PHONE_REFUSALS = [
  'pickup_unavailable',
  'area_not_served',
  'below_minimum',
  'ordering_unavailable',
  'mode_unavailable',
] as const;

/** The dish being set up before it's added: its choices and how many. */
interface Choosing {
  dish: Dish;
  config: LineConfig;
  quantity: number;
}

/**
 * The waiter's order pad, for guests who don't order on their phone: pick dishes from the
 * branch's menu (search, categories, one tap for a dish without choices), set sizes and
 * choices where a dish has them, then review — guest name, quantities, a note for the kitchen
 * — and send. A new order goes on its own bill (POST …/tables/:table/orders); added items go on
 * the order's bill as a new round (POST …/orders/:id/rounds); a change replaces a round's items
 * (PATCH …/orders/:id/rounds/:round) and opens on the review with them. A phone order
 * (POST …/orders/phone) asks the number first, so a repeat guest's details and last dishes come
 * in a tap each (KnownGuestCard), and reviews the customer, the pickup time or address and how they pay;
 * `onPhoneTaken` hears of it (to take a payment made now). A counter sale (POST …/orders/counter)
 * asks nothing and is paid before it's saved (CounterCheckout), then the pad clears for the next
 * customer. Fresh each time.
 */
export function OrderPad({
  target,
  onClose,
  onPhoneTaken,
}: {
  target: PadTarget | null;
  onClose: () => void;
  onPhoneTaken?: (order: Order, paidNow: boolean) => void;
}) {
  const { region } = useAdminWorkspace();
  const { loading } = useBranchMenu(region);
  if (!target) return null;
  // A round's dishes are put on the pad from the menu as it opens: opened before the menu is in,
  // it would be empty, and saving it would take them all off.
  if (target.kind === 'edit' && loading) return <LoadingSignal />;
  return <Pad target={target} onClose={onClose} onPhoneTaken={onPhoneTaken} />;
}

function Pad({
  target: opened,
  onClose,
  onPhoneTaken,
}: {
  target: PadTarget;
  onClose: () => void;
  onPhoneTaken?: ((order: Order, paidNow: boolean) => void) | undefined;
}) {
  // What it opened for; adding to a bill that's paid meanwhile, a new order with the same dishes.
  const [target, setTarget] = useState(opened);
  // Said on the review (not a toast, which would cover Send): that, or dishes the server refused.
  const [notice, setNotice] = useState<string | undefined>();
  const t = useContent('common');
  const cart = useContent('cart');
  const { branch, region, money, can } = useAdminWorkspace();
  // A phone order (new, or one being changed) prices and checks as takeaway or delivery; a counter
  // sale is priced as takeaway.
  const phoneMode: PhoneMode | undefined =
    target.kind === 'phone' ? target.mode : target.kind === 'edit' ? target.mode : undefined;
  const counter = target.kind === 'counter';
  const mode = counter ? 'takeaway' : (phoneMode ?? 'dineIn');
  const { showToast } = useToast();
  const client = useQueryClient();
  // Dishes over the package's (ADR-056) can't be sold: the pad leaves them out.
  const { menu: whole, sellable } = useBranchMenu(region);
  // What's on a round being changed can stay on it, so there the pad knows them all.
  const menu = target.kind === 'edit' ? whole : sellable;
  // Happy hour: the server takes the dine-in offers on now off a waiter's order, so the pad
  // shows them too (offer price, menu price struck through, the discount on the bill).
  const promotions = useQuery(branchPromotionsQuery(region.id)).data;
  const minute = useMinute();
  const offers = useMemo(
    () =>
      promotions && minute !== null
        ? activeOffers(promotions.offers, new Date(minute), region.timezone, mode)
        : [],
    [promotions, minute, region.timezone, mode],
  );
  // A phone order's details; the delivery area sets the fee and the minimum.
  const [draft, setDraft] = useState<PhoneDraft>(emptyPhoneDraft);
  const [tried, setTried] = useState(false);
  // The delivery's area: the one being typed, or (changing an order) the order's own.
  const area = target.kind === 'edit' ? (target.area ?? '') : draft.address.area;
  const zone = mode === 'delivery' ? findZone(region.modes.delivery.zones, area) : undefined;
  const quoteFor = (some: CartLine[]) =>
    zone ? quoteDelivery(zone, area, itemTotal(some)) : undefined;
  /** The discounts staff gave on the dishes of the round being changed. */
  const given = target.kind === 'edit' ? dishDiscounts(target.order, target.round.number) : [];
  /**
   * The lines' bill. Changing a round, what `was` on it keeps the price it was ordered at, and
   * the discounts given on its dishes.
   */
  const price = (some: CartLine[], was?: OrderRound['items']) => {
    const now: (CartLine & { offer?: AppliedOffer })[] = menu
      ? applyOffers(some, menu, offers)
      : some;
    const rows: KeptRow<(typeof now)[number]>[] = menu
      ? keepOrderedPrices(now, was ?? [], menu, given)
      : now.map((line) => ({ line, parts: [line], ordered: 0 }));
    const billed = billedLines(rows);
    const { minorUnit } = region.currency;
    const kept = keptDiscounts(rows, was ? given : [], minorUnit);
    const discounts = [...offerDiscounts(billed, minorUnit), ...kept.bill];
    const quote = quoteFor(billed);
    const delivery = quote
      ? { fee: quote.fee, taxable: region.modes.delivery.feeTaxable }
      : undefined;
    return { rows, kept, quote, bill: calculateBill(billed, region, delivery, discounts) };
  };
  const labels = useMemo(() => cartLineLabels(cart, money), [cart, money]);
  const take = useTakeTableOrder();
  const takePhone = useTakePhoneOrder();
  const addRound = useAddStaffRound();
  const editRound = useEditStaffRound();
  const sell = useTakeCounterSale();
  // Counter sales: given at once or made by the kitchen, and what the last one came to.
  const [counterGive, setCounterGive] = useCounterGive();
  const give =
    counter && can('service.respond') ? { on: counterGive, onChange: setCounterGive } : undefined;
  const [result, setResult] = useState<CounterResult | null>(null);
  // Station tickets (KOT, BOT…) for what's sent: where this device prints them, sent with
  // `printHere` (the server marks them printed, so no kitchen screen or print desk prints them
  // too) and printed at once; else offered on the toast (claimed then). Backend only.
  const printable = isBackendEnabled();
  const [padPrint, setPadPrint] = usePadPrint();
  const printHere = printable && padPrint;
  const printFlag = printHere ? { printHere: true } : {};
  const tickets = useTicketPrints();
  const { prepare } = tickets;
  useEffect(() => {
    if (printHere) prepare();
  }, [prepare, printHere]);
  const printAfter = (job: TicketJob) => {
    if (!printable) return {};
    if (printHere) {
      tickets.print(job.kind === 'copy' ? job : { ...job, printed: true });
      return {};
    }
    return {
      actionLabel: t('adminOrderPad.printTickets.action'),
      onAction: () => tickets.print(job),
    };
  };
  const sending =
    take.isPending || takePhone.isPending || addRound.isPending || editRound.isPending;
  // One order or round per pad (one sale at a time at the counter): sent again after a lost
  // answer, the server returns the one it took.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  // What an added round without a clear answer had in it: the server may have added that.
  const unansweredRound = useRef<string | null>(null);

  // A change starts from the round's items; those no longer on the menu come off.
  const [start] = useState(() =>
    target.kind === 'edit' && menu
      ? reorderLines(target.round.items, menu, { ordered: true })
      : { lines: [], skipped: [] },
  );
  const [lines, setLines] = useState<CartLine[]>(() =>
    start.lines.reduce<CartLine[]>((all, l) => addLine(all, l.dish, l.config, l.quantity), []),
  );
  // A dish taken off the menu while the pad is open comes off the pad, named on the review: the
  // server refuses it (audit M10), and the review can't show it to take off.
  const [seenMenu, setSeenMenu] = useState(menu);
  const [dropped, setDropped] = useState<string[]>([]);
  if (menu !== seenMenu) {
    setSeenMenu(menu);
    const gone = menu ? lines.filter((l) => !menu.getDish(l.dishSlug)) : [];
    if (gone.length > 0) {
      setLines(lines.filter((l) => !gone.includes(l)));
      const names = gone.map((l) => seenMenu?.getDish(l.dishSlug)?.name ?? l.dishSlug);
      setDropped([...new Set([...dropped, ...names])]);
      // Said by the note above; another dish refused is named again on the next Send.
      setNotice(undefined);
    }
  }
  const [step, setStep] = useState<'menu' | 'review'>(target.kind === 'edit' ? 'review' : 'menu');
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  // The menu's search and category, kept while the pad is open (between dishes and steps).
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  // What it opened with: closing after a change asks first (the dishes would be lost).
  const [opening] = useState(lines);
  const [leaving, setLeaving] = useState(false);
  const changed = JSON.stringify(lines) !== JSON.stringify(opening);
  const requestClose = () => {
    // A counter sale being saved: it stays, to say whether it went through.
    if (sell.isPending) return;
    if (changed && !sending) setLeaving(true);
    else onClose();
  };
  // "Same again": the last round of the order being added to, on today's menu; once per pad.
  const [repeated, setRepeated] = useState<string[] | null>(null);
  const again =
    target.kind === 'add' && menu && !repeated
      ? reorderLines(
          lastRoundItems({ rounds: target.order.rounds, items: target.order.items ?? [] }),
          menu,
        )
      : undefined;
  // A phone order's caller, once their number is complete: what to fill in, and their last dishes.
  const caller = useKnownGuest(target.kind === 'phone' ? draft.phone : undefined);
  const areas = deliveryAreas(region.modes.delivery.zones);
  const [filled, setFilled] = useState<Partial<PhoneDraft> | null>(null);
  // The lines before and after "Same as last order" (once per number).
  const [lastOrder, setLastOrder] = useState<{ before: CartLine[]; after: CartLine[] } | null>(
    null,
  );
  /** Another number is another caller: what the first one's brought in goes, unless changed. */
  const changeDraft = (next: PhoneDraft) => {
    if (next.phone === draft.phone) {
      setDraft(next);
      return;
    }
    setDraft(filled ? takeBack(next, filled, emptyPhoneDraft()) : next);
    setFilled(null);
    if (lastOrder) {
      if (lines === lastOrder.after) setLines(lastOrder.before);
      setLastOrder(null);
      setRepeated(null);
    }
  };
  const callerCard = (withDishes: boolean) => {
    if (!caller || target.kind !== 'phone') return null;
    const details = orderDetailsFrom(caller, draft, target.mode, areas);
    const last =
      withDishes && menu && caller.lastOrder && !lastOrder
        ? reorderLines(caller.lastOrder.items, menu)
        : undefined;
    const delivery = target.mode === 'delivery' && caller.address !== undefined;
    return (
      <KnownGuestCard
        guest={caller}
        onUse={
          Object.keys(details).length > 0
            ? () => {
                setDraft({ ...draft, ...details });
                setFilled({ ...filled, ...details });
              }
            : undefined
        }
        used={filled !== null}
        again={
          last && last.lines.length > 0
            ? {
                count: last.lines.reduce((n, l) => n + l.quantity, 0),
                onAdd: () => {
                  const after = last.lines.reduce<CartLine[]>(
                    (all, l) => addLine(all, l.dish, l.config, l.quantity),
                    lines,
                  );
                  setLines(after);
                  setLastOrder({ before: lines, after });
                  setRepeated(last.skipped);
                },
              }
            : undefined
        }
        outsideArea={delivery && !deliversTo(caller, areas)}
        askAddress={delivery && deliversTo(caller, areas)}
      />
    );
  };
  // Dishes left out: not on the menu when repeated, or taken off it while the pad is open.
  const leftOut = [...new Set([...(repeated ?? []), ...dropped])];
  const [guest, setGuest] = useState(target.kind === 'new' ? (target.guest ?? '') : '');
  const [kitchenNote, setKitchenNote] = useState(
    target.kind === 'edit' ? (target.round.kitchenNote ?? '') : '',
  );
  const totals = padTotals(lines);
  // What the guest pays for these lines: offers off; taxes, service charge and round off in. A
  // counter sale is paid at this amount, so its prices are the menu's now.
  const priced = price(
    counter && menu ? pricedNow(lines, menu) : lines,
    target.kind === 'edit' ? target.round.items : undefined,
  );
  const billTotal = priced.bill.total;
  // A phone order: the pickup time it will go with, what's missing, and the minimum order.
  const pickupAt =
    target.kind === 'phone' && target.mode === 'takeaway' && minute !== null
      ? pickupToSend(draft.pickupAt, pickupOptions(region, new Date(minute)))
      : null;
  const phoneErrors =
    target.kind === 'phone'
      ? phoneDraftErrors(draft, target.mode, region.mobile, areas, pickupAt)
      : {};
  const short =
    phoneMode && !(target.kind === 'edit' && target.order.counter)
      ? minimumOrder(region, phoneMode, priced.bill.itemTotal, priced.quote)
      : null;

  const title =
    target.kind === 'phone'
      ? t(`adminOrderPad.phone.title.${target.mode}`)
      : target.kind === 'counter'
        ? t('adminOrderPad.counter.button')
        : target.kind === 'add'
          ? t('adminOrderPad.titleAdd', { order: target.order.id })
          : target.kind === 'edit'
            ? t('adminOrderPad.titleEdit', { order: target.order.id })
            : t('adminOrderPad.titleNew', { table: target.table });
  // Setting up a dish: which order it's for. Otherwise: whose order, or the step.
  let subtitle = t(`adminOrderPad.steps.${step}`);
  if (target.kind === 'add') {
    subtitle = t('adminOrderPad.subtitleAdd', {
      name: target.order.customerName,
      table: target.table,
    });
  }
  if (target.kind === 'edit') {
    subtitle =
      target.table !== undefined
        ? t('adminOrderPad.subtitleEdit', {
            name: target.order.customerName,
            table: target.table,
            round: target.round.number,
          })
        : target.order.counter
          ? t('adminOrderPad.counter.subtitleEdit', { name: target.order.customerName })
          : t('adminOrderPad.subtitleEditPhone', {
              name: target.order.customerName,
              mode: t(`adminOrderPad.phone.modes.${target.mode ?? 'takeaway'}`),
            });
  }
  if (choosing) subtitle = title;
  // The dish being set up, at its offer price when one is on (before taxes, like the menu).
  const chosenTotal = ({ dish, config, quantity }: Choosing) => {
    const { bill } = price(addLine([], dish, config, quantity));
    return bill.itemTotal - bill.discountMinor / region.currency.minorUnit;
  };
  const back = choosing
    ? () => setChoosing(null)
    : step === 'review'
      ? () => setStep('menu')
      : undefined;

  // Dishes it can't take as sent (taken off the menu, a size or extras changed): named on the
  // review, to take off or choose again (audit M10).
  const unavailable = (error: unknown) => {
    if (!isApiError(error, 'item_unavailable')) return false;
    // Read the menu again: a dish taken off it comes off the pad.
    void refreshAfter(client, 'menuChanged', region.id);
    setNotice(t('adminOrderPad.cantSend', { items: (error.body?.items ?? []).join(', ') }));
    setStep('review');
    return true;
  };

  /** A counter sale is saved: the pad says how it went and starts the next one. */
  const nextCustomer = (saved: CounterResult) => {
    setResult(saved);
    if (saved.kind === 'sold' && printHere && !isFinished(saved.order)) {
      printAfter({ kind: 'sent', order: saved.order, round: 1 });
    }
    setIdempotencyKey(crypto.randomUUID());
    setLines([]);
    setGuest('');
    setKitchenNote('');
    setNotice(undefined);
    setDropped([]);
    setQuery('');
    setStep('menu');
  };

  const send = () => {
    // A counter sale is saved by its payment (CounterCheckout).
    if (target.kind === 'counter') return;
    const done = (message: string, order: Order, round: number, duration?: number) => {
      showToast(message, {
        tone: 'success',
        ...(duration !== undefined ? { duration } : {}),
        ...printAfter({ kind: 'sent', order, round }),
      });
      onClose();
    };
    const failed = (error: unknown) => {
      if (unavailable(error)) return;
      showToast(failedMessage(t, error, t('adminOrderPad.failed')), { tone: 'error' });
    };
    const note = kitchenNote.trim() || undefined;
    if (target.kind === 'phone') {
      setTried(true);
      if (hasErrors(phoneErrors) || pickupAt === undefined || (short && short.shortBy > 0)) return;
      takePhone.mutate(
        {
          branchId: branch.id,
          body: phoneRequest(draft, target.mode, lines, {
            ...(note ? { kitchenNote: note } : {}),
            idempotencyKey,
            pickupAt,
            printHere,
          }),
        },
        {
          onSuccess: (order) => {
            showToast(
              t('adminOrderPad.phone.sent', { token: order.token ?? '–', order: order.id }),
              {
                tone: 'success',
                ...printAfter({ kind: 'sent', order, round: 1 }),
              },
            );
            onPhoneTaken?.(order, draft.paidNow);
            onClose();
          },
          onError: (error) => {
            if (unavailable(error)) return;
            const code = error instanceof ApiError ? error.code : undefined;
            const known = PHONE_REFUSALS.find((c) => c === code);
            showToast(
              known
                ? t(`adminOrderPad.phone.refused.${known}`)
                : failedMessage(t, error, t('adminOrderPad.failed')),
              {
                tone: 'error',
              },
            );
          },
        },
      );
    } else if (target.kind === 'edit') {
      // A phone order still has its mode's minimum (a delivery its area's).
      if (short && short.shortBy > 0) {
        // Said on the review.
        setStep('review');
        return;
      }
      editRound.mutate(
        {
          branchId: branch.id,
          orderId: target.order.id,
          round: target.round.number,
          body: { kitchenNote: note, lines: padRequest(lines), ...printFlag },
        },
        {
          onSuccess: ({ order, refunded }) => {
            const saved = t('adminOrderPad.saved', { order: order.id });
            showToast(
              refunded > 0
                ? `${saved} · ${t('adminOrderPad.refund', { amount: money.format(refunded) })}`
                : saved,
              {
                tone: 'success',
                ...printAfter({
                  kind: 'changed',
                  order,
                  round: target.round.number,
                  before: target.round.items,
                }),
              },
            );
            onClose();
          },
          onError: failed,
        },
      );
    } else if (target.kind === 'new') {
      take.mutate(
        {
          branchId: branch.id,
          table: target.table,
          body: {
            customerName: guest.trim() || t('adminOrderPad.guest.default', { table: target.table }),
            kitchenNote: note,
            lines: padRequest(lines),
            idempotencyKey,
            ...printFlag,
          },
        },
        {
          onSuccess: (order) => done(t('adminOrderPad.sentNew', { order: order.id }), order, 1),
          onError: failed,
        },
      );
    } else {
      const body = { kitchenNote: note, lines: padRequest(lines) };
      const sent = JSON.stringify(body);
      const earlier = unansweredRound.current;
      addRound.mutate(
        {
          branchId: branch.id,
          orderId: target.order.id,
          body: { ...body, idempotencyKey, ...printFlag },
        },
        {
          onSuccess: (order) => {
            // Changed since the first try, which went through: only the first is on the order.
            const changed =
              order.alreadyAdded !== undefined && earlier !== null && earlier !== sent;
            done(
              t(changed ? 'adminOrderPad.alreadyAdded' : 'adminOrderPad.sentAdd', {
                order: order.id,
              }),
              order,
              order.alreadyAdded ?? lastRound(order),
              changed ? ALREADY_PLACED_MS : undefined,
            );
          },
          onError: (error) => {
            // Paid while the pad was open: its bill never goes up, so the dishes become a new
            // order for the same guest, on review to check and send (audit H3).
            if (isApiError(error, 'bill_paid')) {
              const name = target.order.customerName;
              setTarget({ kind: 'new', table: target.table, guest: name });
              setGuest(name);
              setStep('review');
              setNotice(t('adminOrderPad.billPaid', { order: target.order.id, name }));
              return;
            }
            const refused =
              error instanceof ApiError && !error.isNetworkError && error.status < 500;
            if (!refused) unansweredRound.current ??= sent;
            failed(error);
          },
        },
      );
    }
  };

  let body;
  let footer;
  if (choosing) {
    body = (
      <PadChoose
        dish={choosing.dish}
        config={choosing.config}
        quantity={choosing.quantity}
        onChange={(config, quantity) => setChoosing({ ...choosing, config, quantity })}
      />
    );
    footer = (
      <Button
        block
        iconStart="plus"
        meta={money.format(chosenTotal(choosing))}
        onClick={() => {
          setLines(addLine(lines, choosing.dish, choosing.config, choosing.quantity));
          setChoosing(null);
        }}
      >
        {t('adminOrderPad.choose.add')}
      </Button>
    );
  } else if (step === 'review' && menu) {
    body = (
      <PadReview
        target={target}
        menu={menu}
        labels={labels}
        rows={priced.rows}
        discounts={priced.kept}
        bill={priced.bill}
        onQuantity={(key, quantity) => setLines(setQuantity(lines, key, quantity))}
        removed={[...start.skipped, ...dropped]}
        notice={notice}
        onAddMore={() => setStep('menu')}
        guest={guest}
        onGuest={setGuest}
        details={
          target.kind === 'phone' ? (
            <PhoneDetails
              mode={target.mode}
              value={draft}
              onChange={changeDraft}
              known={callerCard(false)}
              errors={tried ? phoneErrors : {}}
              canCollect={can('payments.collect')}
            />
          ) : undefined
        }
        shortBy={
          short && short.shortBy > 0
            ? t('adminOrderPad.phone.shortBy', {
                amount: money.format(short.shortBy),
                minimum: money.format(short.minimum),
              })
            : undefined
        }
        kitchenNote={kitchenNote}
        // Given at once, the kitchen gets nothing: no note or tickets for it.
        onKitchenNote={give?.on ? undefined : setKitchenNote}
        printTickets={printable && !give?.on ? { on: padPrint, onChange: setPadPrint } : undefined}
      />
    );
    footer = (
      <Button
        block
        iconStart="check"
        loading={sending}
        disabled={totals.items === 0}
        meta={money.format(billTotal)}
        onClick={send}
      >
        {target.kind === 'edit' ? t('adminOrderPad.save') : t('adminOrderPad.send')}
      </Button>
    );
  } else {
    body = sellable && (
      <PadMenu
        menu={sellable}
        offers={offers}
        lines={lines}
        query={query}
        onQuery={setQuery}
        category={category}
        onCategory={setCategory}
        lead={
          target.kind === 'phone' && (
            <>
              <PhoneInput
                id="phone-number"
                label={t('adminOrderPad.phone.number')}
                rules={region.mobile}
                value={draft.phone}
                showCountryCode={false}
                onChange={(phone) => changeDraft({ ...draft, phone })}
              />
              {callerCard(true)}
            </>
          )
        }
        top={
          <>
            {/* Said here too: the order can be sent without opening the review. */}
            {leftOut.length > 0 && (
              <p className={styles.removed} role="status">
                {t('adminOrderPad.againSkipped', { items: leftOut.join(', ') })}
              </p>
            )}
            {again && again.lines.length > 0 && (
              <button
                type="button"
                className={styles.again}
                onClick={() => {
                  setLines(
                    again.lines.reduce<CartLine[]>(
                      (all, l) => addLine(all, l.dish, l.config, l.quantity),
                      lines,
                    ),
                  );
                  setRepeated(again.skipped);
                }}
              >
                <Icon name="refresh" size="sm" />
                {t.plural(
                  'adminOrderPad.again',
                  again.lines.reduce((n, l) => n + l.quantity, 0),
                )}
              </button>
            )}
          </>
        }
        onAdd={(dish, variantId) => setLines(addLine(lines, dish, plainConfig(dish, variantId)))}
        onChoose={(dish) => setChoosing({ dish, config: defaultConfig(dish), quantity: 1 })}
        onQuantity={(key, quantity) => setLines(setQuantity(lines, key, quantity))}
      />
    );
    // A phone order needs the customer's details first; the rest send from here.
    footer =
      target.kind === 'phone' ? (
        <Button
          block
          iconEnd="arrow"
          disabled={totals.items === 0}
          meta={
            totals.items > 0
              ? [t.plural('adminOrderPad.items', totals.items), money.format(billTotal)].join(' · ')
              : undefined
          }
          onClick={() => setStep('review')}
        >
          {t('adminOrderPad.review')}
        </Button>
      ) : (
        <div className={styles.footerRow}>
          <Button
            block
            variant="secondary"
            disabled={totals.items === 0}
            meta={totals.items > 0 ? t.plural('adminOrderPad.items', totals.items) : undefined}
            onClick={() => setStep('review')}
          >
            {t('adminOrderPad.review')}
          </Button>
          <Button
            block
            iconStart="check"
            loading={sending}
            disabled={totals.items === 0}
            meta={totals.items > 0 ? money.format(billTotal) : undefined}
            onClick={send}
          >
            {target.kind === 'edit' ? t('adminOrderPad.save') : t('adminOrderPad.send')}
          </Button>
        </div>
      );
  }
  if (counter && !choosing) {
    footer = menu && (
      <CounterCheckout
        step={step}
        menu={menu}
        lines={lines}
        sale={{
          customerName: guest.trim() || t('adminOrderPad.counter.walkIn'),
          lines: priced.rows.map((row) => row.line),
          bill: priced.bill,
          at: new Date(minute ?? 0).toISOString(),
        }}
        kitchenNote={kitchenNote}
        idempotencyKey={idempotencyKey}
        give={give}
        printHere={printHere}
        sell={sell}
        onReview={() => setStep('review')}
        onDone={nextCustomer}
        onUnavailable={unavailable}
      />
    );
  }
  if (leaving) {
    footer = (
      <div className={styles.leave} role="alert">
        <p>{t('adminOrderPad.leave.question')}</p>
        <div className={styles.footerRow}>
          <Button variant="secondary" block onClick={() => setLeaving(false)}>
            {t('adminOrderPad.leave.keep')}
          </Button>
          <Button variant="ghost" block onClick={onClose}>
            {t('adminOrderPad.leave.close')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Dialog
      open
      onClose={requestClose}
      // Once dishes are picked, a tap beside the pad leaves it open (they'd be lost).
      closeOnOutside={changed ? false : undefined}
      presentation="panel"
      className={styles.pad}
      // Each counter sale is new pages: the next customer's start at the top.
      page={choosing ? 'choose' : `${step}-${idempotencyKey}`}
      title={title}
      labelledBy="pad-title"
      header={
        <>
          <div className={styles.header}>
            {back && (
              <IconButton
                icon="back"
                label={t('adminOrderPad.back')}
                variant="soft"
                onClick={back}
              />
            )}
            <div className={styles.heading}>
              <h2 id="pad-title" className={styles.title}>
                {choosing ? choosing.dish.name : title}
              </h2>
              <p className={styles.subtitle}>{subtitle}</p>
            </div>
            <IconButton
              icon="x"
              label={t('adminOrderPad.close')}
              variant="soft"
              onClick={requestClose}
            />
          </div>
          {counter && <CounterStrip result={result} />}
        </>
      }
      footer={footer}
    >
      {body}
    </Dialog>
  );
}
