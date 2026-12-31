'use client';

import { useMemo, useState } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { useContent } from '@/api/hooks';
import { useTakeCounterSale } from '@/api/mutations';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Dialog, IconButton, PhoneInput } from '@/components/ui';
import { cartLineLabels } from '@/hooks/useCartLineLabels';
import { defaultConfig } from '@/lib/cartLine';
import { pricedNow, type CounterResult } from '@/lib/counterSale';
import { reorderLines } from '@/lib/lifecycle';
import { minimumOrder, pickupOptions } from '@/lib/fulfilment';
import {
  addLine,
  lastRoundItems,
  padTotals,
  phoneDraftErrors,
  pickupToSend,
  plainConfig,
  setQuantity,
  type PhoneMode,
} from '@/lib/orderPad';
import { isFinished } from '@/lib/orders';
import type { CartLine, LineConfig } from '@/types/cart';
import type { CategoryId, Dish } from '@/types/menu';
import type { Order } from '@/types/order';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CounterCheckout } from './CounterCheckout';
import { CounterStrip } from './CounterStrip';
import { PadChoose } from './PadChoose';
import { PadLeave, PadMenuFooter } from './PadFooter';
import { PadMenu } from './PadMenu';
import { PadMenuTop } from './PadMenuTop';
import { PadReview } from './PadReview';
import type { PadTarget } from './padTarget';
import { padTitles } from './padTitles';
import { PhoneDetails } from './PhoneDetails';
import { usePadCaller } from './usePadCaller';
import { usePadLines } from './usePadLines';
import { usePadPricing } from './usePadPricing';
import { useCounterGive } from './usePadPrint';
import { usePadSend } from './usePadSend';
import { usePadTickets } from './usePadTickets';
import styles from './OrderPad.module.css';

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
  const { region, money, can } = useAdminWorkspace();
  // A phone order (new, or one being changed) prices and checks as takeaway or delivery; a counter
  // sale is priced as takeaway.
  const phoneMode: PhoneMode | undefined =
    target.kind === 'phone' ? target.mode : target.kind === 'edit' ? target.mode : undefined;
  const counter = target.kind === 'counter';
  const mode = counter ? 'takeaway' : (phoneMode ?? 'dineIn');

  // Dishes over the package's (ADR-056) can't be sold: the pad leaves them out.
  const { menu: whole, sellable } = useBranchMenu(region);
  // What's on a round being changed can stay on it, so there the pad knows them all.
  const menu = target.kind === 'edit' ? whole : sellable;
  // Another dish refused is named again on the next Send; what came off is said by its own note.
  const { lines, setLines, skipped, dropped, setDropped, changed } = usePadLines(target, menu, () =>
    setNotice(undefined),
  );
  // "Same again" (or the caller's last dishes) is on the pad; once per pad.
  const [repeated, setRepeated] = useState<string[] | null>(null);
  const { draft, changeDraft, callerCard, areas } = usePadCaller({
    target,
    menu,
    lines,
    setLines,
    setRepeated,
  });
  const [tried, setTried] = useState(false);
  // The delivery's area: the one being typed, or (changing an order) the order's own.
  const area = target.kind === 'edit' ? (target.area ?? '') : draft.address.area;
  const { offers, minute, price } = usePadPricing({ target, menu, mode, area });
  const labels = useMemo(() => cartLineLabels(cart, money), [cart, money]);
  const sell = useTakeCounterSale();
  // Counter sales: given at once or made by the kitchen, and what the last one came to.
  const [counterGive, setCounterGive] = useCounterGive();
  const give =
    counter && can('service.respond') ? { on: counterGive, onChange: setCounterGive } : undefined;
  const [result, setResult] = useState<CounterResult | null>(null);
  const tickets = usePadTickets();
  const { printable, padPrint, setPadPrint, printHere, printAfter } = tickets;
  // One order or round per pad (one sale at a time at the counter): sent again after a lost
  // answer, the server returns the one it took.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<'menu' | 'review'>(target.kind === 'edit' ? 'review' : 'menu');
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  // The menu's search and category, kept while the pad is open (between dishes and steps).
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryId | 'all'>('all');
  const [leaving, setLeaving] = useState(false);
  // The last round of the order being added to, on today's menu.
  const again =
    target.kind === 'add' && menu && !repeated
      ? reorderLines(
          lastRoundItems({ rounds: target.order.rounds, items: target.order.items ?? [] }),
          menu,
        )
      : undefined;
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
  const shortBy = Math.max(0, short?.shortBy ?? 0);
  const { send, sending, unavailable } = usePadSend({
    target,
    setTarget,
    lines,
    guest,
    setGuest,
    kitchenNote,
    phone: { draft, errors: phoneErrors, pickupAt, onTried: () => setTried(true) },
    shortBy,
    idempotencyKey,
    tickets,
    setNotice,
    setStep,
    onPhoneTaken,
    onClose,
  });
  const requestClose = () => {
    // A counter sale being saved: it stays, to say whether it went through.
    if (sell.isPending) return;
    if (changed && !sending) setLeaving(true);
    else onClose();
  };

  const { title, subtitle } = padTitles(t, target, step);
  const sendLabel = target.kind === 'edit' ? t('adminOrderPad.save') : t('adminOrderPad.send');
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
        removed={[...skipped, ...dropped]}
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
          short && shortBy > 0
            ? t('adminOrderPad.phone.shortBy', {
                amount: money.format(shortBy),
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
        {sendLabel}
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
          <PadMenuTop
            leftOut={leftOut}
            again={again?.lines}
            onAgain={() => {
              if (!again) return;
              setLines(
                again.lines.reduce<CartLine[]>(
                  (all, l) => addLine(all, l.dish, l.config, l.quantity),
                  lines,
                ),
              );
              setRepeated(again.skipped);
            }}
          />
        }
        onAdd={(dish, variantId) => setLines(addLine(lines, dish, plainConfig(dish, variantId)))}
        onChoose={(dish) => setChoosing({ dish, config: defaultConfig(dish), quantity: 1 })}
        onQuantity={(key, quantity) => setLines(setQuantity(lines, key, quantity))}
      />
    );
    footer = (
      <PadMenuFooter
        phone={target.kind === 'phone'}
        items={totals.items}
        total={billTotal}
        sendLabel={sendLabel}
        sending={sending}
        onReview={() => setStep('review')}
        onSend={send}
      />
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
  if (leaving) footer = <PadLeave onKeep={() => setLeaving(false)} onClose={onClose} />;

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
              {/* Setting up a dish: which order it's for. */}
              <p className={styles.subtitle}>{choosing ? title : subtitle}</p>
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
