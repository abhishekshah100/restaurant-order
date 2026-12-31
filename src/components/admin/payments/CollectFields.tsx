'use client';

import dynamic from 'next/dynamic';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Fragment, useState } from 'react';
import { useCashRegister, useContent, useReservations } from '@/api/hooks';
import { isBackendEnabled } from '@/api/backend';
import { MAX_PARTS, type CollectTableRequest } from '@/api/contracts';
import { Banner, Button, Icon } from '@/components/ui';
import { dueOn } from '@/lib/adminOrders';
import { WAIVE_REASONS, changeDue, splitShares } from '@/lib/adminPayments';
import { cx } from '@/lib/cx';
import { paidAmount } from '@/lib/lifecycle';
import { tablesHeld } from '@/lib/reservations';
import { orderBill } from '@/lib/orders';
import {
  canAddPart,
  nextMethod,
  partsRequest,
  restOf,
  rowAmount,
  takesProof,
  type PartRow,
} from '@/lib/paymentParts';
import { hasFeature } from '@/lib/adminPlan';
import type { AtTableMethodKey } from '@/types/branch';
import type { Order, WaiveReason } from '@/types/order';
import { billRows } from '../../cart/PriceSummary';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { AmountInput, RadioTiles, SumRows, parseAmount } from './PaymentFields';
import { methodIcon, usePaymentText } from './usePaymentText';
import { PaymentPartsFields } from './PaymentPartsFields';
import { ShowQrButton } from './PaymentQrView';
import { useDishStation } from '../orders/useDishStation';
import { ProofPicker } from './ProofPicker';
import { useProofPhotos } from './useProofPhotos';
import styles from './PaymentDialogs.module.css';

// Downloaded when "Open register" is tapped.
const OpenDrawerFields = dynamic(
  () => import('../cash/OpenDrawerFields').then((m) => m.OpenDrawerFields),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/** "Split evenly": the ways offered (up to the most parts a payment takes). */
const EVEN_SPLITS = [2, 3, 4].filter((ways) => ways <= MAX_PARTS);

/** The one way paid's photos, while it's the only one (a row of its own once there are more). */
const SINGLE = 'single';

/** The branch's ways to pay staff, cash first (the rest in the branch's order). */
const cashFirst = (methods: readonly AtTableMethodKey[]): AtTableMethodKey[] =>
  methods.includes('cash') ? ['cash', ...methods.filter((m) => m !== 'cash')] : [...methods];

let nextRowId = 0;
const newRow = (method: AtTableMethodKey, amount = ''): PartRow => ({
  id: `part-${String((nextRowId += 1))}`,
  method,
  amount,
});

/**
 * What staff choose when they take what's due in person, for one order or a table: how the guest
 * paid (the branch's ways to pay staff) — one way, or several (half cash, half UPI), each way
 * other than cash with optional proof photos — any part of the bill left (with why), and for
 * cash paid in one way, what was handed over and the change.
 */
export function useCollectChoice(orders: readonly Order[]) {
  const { branch, region, money } = useAdminWorkspace();
  // Cash first, and chosen to start with: most guests at a table pay that way.
  const methods = cashFirst(region.payments.atTable);
  const [method, chooseMethod] = useState<AtTableMethodKey>(methods[0]!);
  const proofs = useProofPhotos(branch.id);
  // Cash needs the branch's cash register open (the server refuses it otherwise), where the
  // package has the cash register; without it, cash is taken with no drawer.
  const drawer = hasFeature(branch, 'cashRegister');
  const register = useCashRegister(branch.id, isBackendEnabled() && drawer).data;
  // A party seated at these orders' table with a deposit held: it pays its part first.
  const tables = new Set(orders.flatMap((o) => (o.table === undefined ? [] : [o.table])));
  // (No reservations in the package: no bookings, so no deposits to look for.)
  const booking = useReservations(
    isBackendEnabled() && hasFeature(branch, 'reservations') ? branch.id : undefined,
  ).data?.reservations.find(
    (r) =>
      r.status === 'seated' &&
      r.deposit?.status === 'held' &&
      r.deposit.amount > (r.deposit.used ?? 0) &&
      // Not a party that has left: what's left of its advance isn't the next guests'.
      tablesHeld(r).some((n) => tables.has(n)),
  );
  const [useDeposit, setUseDeposit] = useState(true);
  // Several ways and photos are kept by the backend (the mock takes one way, no photos); several
  // ways are the package's split payment.
  const withParts = isBackendEnabled() && hasFeature(branch, 'splitPayment');
  // Leaving part of the bill unpaid is one of the package's bill options.
  const canLeave = hasFeature(branch, 'billOptions');
  // Paid in several ways: the rows, the last taking the rest. Null: one way.
  const [rows, setRows] = useState<PartRow[] | null>(null);
  const setMethod = (next: AtTableMethodKey) => {
    if (!takesProof(next)) proofs.drop(SINGLE);
    chooseMethod(next);
  };
  // Cash handed over as typed; null until staff type, when it's the exact amount (below).
  const [typedReceived, setReceived] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [leave, setLeave] = useState('');
  const [leaveReason, setLeaveReason] = useState<WaiveReason | null>(null);
  const [keepChange, setKeepChange] = useState(false);
  const due = orders.reduce((sum, o) => sum + dueOn(o), 0);

  // Part of the bill left: an amount (none while the field is empty) up to what's due, and why.
  const typed = leaving ? parseAmount(leave) : null;
  const leaveAmount = typed !== null && typed > 0 ? typed : null;
  const leaveTooMuch = leaveAmount !== null && leaveAmount > due;
  const leaveReady = leaveAmount === null || (!leaveTooMuch && leaveReason !== null);
  const left = leaveAmount !== null && !leaveTooMuch ? leaveAmount : 0;
  // The booking's deposit is a balance across the party's bills: what's left of it, up to what's
  // left of this bill.
  const depositLeft = booking?.deposit ? booking.deposit.amount - (booking.deposit.used ?? 0) : 0;
  const depositUsed =
    booking?.deposit && useDeposit ? Math.min(depositLeft, Math.max(0, due - left)) : 0;
  const toCollect = Math.max(0, Math.round((due - left - depositUsed) * 100) / 100);

  // Untouched, the cash box shows the exact amount (as the Exact tap), following the bill as
  // the deposit, a discount or a part left change it.
  const received = typedReceived ?? String(Math.ceil(toCollect));
  const receivedAmount = method === 'cash' ? parseAmount(received) : null;
  const change =
    receivedAmount !== null ? changeDue(receivedAmount, toCollect, money.minorUnit) : null;
  const short = receivedAmount !== null && change === null;
  // Cash handed over falls short: leaving the difference settles it.
  const shortBy = short && receivedAmount !== null ? toCollect - receivedAmount : 0;
  // The guest lets the restaurant keep the change: it's recorded as a tip on the payment.
  const tip = method === 'cash' && keepChange && change !== null && change > 0 ? change : 0;
  // Cash needs what was handed over, unless the whole bill is left.
  const cashReady = method !== 'cash' || toCollect === 0 || (receivedAmount !== null && !short);

  // Several ways: what the rows before the last add up to; the last is the rest.
  const rest = restOf(rows ?? [], toCollect, money.minorUnit);
  const shownRows = rows?.map((row, i) =>
    i === rows.length - 1 ? { ...row, amount: rest > 0 ? String(rest) : '' } : row,
  );
  const partsReady =
    shownRows !== undefined &&
    rest > 0 &&
    shownRows.every((r) => rowAmount(r.amount) !== null) &&
    !proofs.unsettled(shownRows.map((r) => r.id));

  const usesCash = shownRows
    ? shownRows.some((r) => r.method === 'cash')
    : method === 'cash' && toCollect > 0;
  const cashBlocked = drawer && usesCash && register !== undefined && register.current === null;

  const updateRow = (id: string, change: Partial<PartRow>) =>
    setRows((all) => all?.map((r) => (r.id === id ? { ...r, ...change } : r)) ?? null);
  const parts = {
    /** Paid in more than one way (the guest's cash, then UPI for the rest). */
    /**
     * Split between ways (part cash, part UPI): what's been typed carries over — cash handed
     * over that falls short becomes the first payment, the next one taking the remaining
     * balance.
     */
    start: () => {
      const shortCash =
        method === 'cash' &&
        receivedAmount !== null &&
        receivedAmount > 0 &&
        receivedAmount < toCollect;
      const first = newRow(method, shortCash ? String(receivedAmount) : '');
      proofs.move(SINGLE, first.id);
      setRows([first, newRow(nextMethod(methods, [first]))]);
    },
    /**
     * The bill split evenly `ways` ways (friends paying their share each): a row per share in the
     * way chosen (each can change), the last taking what doesn't divide. Still one payment.
     */
    splitEvenly: (ways: number) => {
      const shares = splitShares(toCollect, ways, money.minorUnit);
      const next = shares.map((share, i) =>
        newRow(method, i === shares.length - 1 ? '' : String(share)),
      );
      if (next[0]) proofs.move(SINGLE, next[0].id);
      setRows(next);
    },
    /** Another way: the one that was the rest keeps what it was; the new one is the rest. */
    add: () =>
      setRows((all) => {
        if (!all || !canAddPart(all)) return all;
        const fixed = all.map((r, i) =>
          i === all.length - 1 ? { ...r, amount: rest > 0 ? String(rest) : '' } : r,
        );
        return [...fixed, newRow(nextMethod(methods, all))];
      }),
    /** A way taken off; with one left, back to paying in one way (its photos kept). */
    remove: (id: string) => {
      if (!rows) return;
      proofs.drop(id);
      const left = rows.filter((r) => r.id !== id);
      if (left.length === 1 && left[0]) {
        chooseMethod(left[0].method);
        proofs.move(left[0].id, SINGLE);
        setRows(null);
      } else {
        setRows(left);
      }
    },
    setMethod: (id: string, next: AtTableMethodKey) => {
      if (!takesProof(next)) proofs.drop(id);
      updateRow(id, { method: next });
    },
    setAmount: (id: string, amount: string) => updateRow(id, { amount }),
  };

  const stopLeaving = () => {
    setLeaving(false);
    setLeave('');
    setLeaveReason(null);
  };

  /**
   * One tap to leave `amount` (with `reason` unless one's chosen): for cash, what's handed over
   * becomes the rest exactly (untouched, it follows by itself), unless the waiter already typed
   * something else.
   */
  const leaveOf = (amount: number, reason?: WaiveReason) => {
    setLeaving(true);
    setLeave(String(amount));
    if (reason && leaveReason === null) setLeaveReason(reason);
    if (
      method === 'cash' &&
      typedReceived !== null &&
      (receivedAmount === null || receivedAmount === toCollect)
    ) {
      setReceived(String(Math.ceil(Math.max(0, due - amount))));
    }
  };

  return {
    methods,
    method,
    setMethod,
    received,
    setReceived,
    receivedAmount,
    leaving,
    startLeaving: () => setLeaving(true),
    stopLeaving,
    leaveOf,
    leave,
    setLeave,
    leaveReason,
    setLeaveReason,
    leaveAmount,
    leaveTooMuch,
    due,
    /** What's taken: what's due less anything left. */
    toCollect,
    left,
    change,
    short,
    shortBy,
    keepChange,
    setKeepChange,
    tip,
    /** The guest handed over less than the bill: leave the rest of it, as no change. */
    leaveShort: () => {
      if (receivedAmount !== null) leaveOf(due - receivedAmount, 'noChange');
    },
    withParts,
    /** Part of the bill may be left unpaid (the package's bill options). */
    canLeave,
    /** Paid in several ways: the rows (the last showing the rest), or undefined for one way. */
    rows: shownRows,
    /** What the rows before the last leave for it (0 or less: they already cover the bill). */
    rest,
    canAddPart: rows !== null && canAddPart(rows),
    parts,
    proofs,
    /** The one way's photos (a row's id for several). */
    single: SINGLE,
    /** Cash is part of it while the cash register is closed: it can't be taken now. */
    cashBlocked,
    /** The drawer's last count, offered when it's opened from here. */
    lastCounted: register?.lastCounted,
    /**
     * Something to take, any part left has a reason, and, for one way, cash handed over covers
     * the rest; for several, each way has an amount and the last a rest. No photo still
     * uploading (or failed and not removed), and no cash while the register is closed.
     */
    ready:
      due > 0 &&
      leaveReady &&
      !cashBlocked &&
      (shownRows ? toCollect > 0 && partsReady : cashReady && !proofs.unsettled([SINGLE])),
    /** The request for POST …/payment (an order's or a table's). */
    /** A seated party's held deposit, and whether it pays its part (the staff's choice). */
    deposit: booking?.deposit
      ? {
          id: booking.id,
          amount: depositLeft,
          used: depositUsed,
          on: useDeposit,
          after: Math.round((depositLeft - depositUsed) * 100) / 100,
        }
      : undefined,
    setUseDeposit,
    body: {
      ...collectWays(),
      // What the form shows as due: the server takes nothing if the bill changed meanwhile.
      due: Math.round(due * money.minorUnit) / money.minorUnit,
      ...(depositUsed > 0 && booking ? { deposit: booking.id } : {}),
      ...(left > 0 && leaveReason ? { waive: { amount: left, reason: leaveReason } } : {}),
      ...(tip > 0 && !shownRows ? { tip } : {}),
    } satisfies CollectTableRequest,
  };

  /** One way (with its photos, as a part of it all), or the rows. */
  function collectWays(): Pick<CollectTableRequest, 'method' | 'parts'> {
    if (shownRows) return { parts: partsRequest(shownRows, proofs.keysOf) };
    const photos = takesProof(method) ? proofs.keysOf(SINGLE) : [];
    return photos.length > 0 && toCollect > 0
      ? { parts: [{ method, amount: toCollect, proofs: photos }] }
      : { method };
  }
}

export type CollectChoice = ReturnType<typeof useCollectChoice>;

/**
 * The one collect form staff see everywhere (an order, the Payments page, a table), built to fit
 * a phone without scrolling: what to collect up top (the bill's breakdown a tap away), how they
 * paid, for cash the amount handed over with the change, and part of the bill to leave — one tap
 * when the guest hands over less, or a round amount to take instead.
 */
export function CollectFields({
  orders,
  choice,
  onCollect,
}: {
  orders: readonly Order[];
  choice: CollectChoice;
  /** The dialog's Collect, offered on the QR too. */
  onCollect: () => void;
}) {
  const t = useContent('common');
  const { region, can } = useAdminWorkspace();
  const { amount: format, methodName } = usePaymentText();
  const [showBill, setShowBill] = useState(false);
  // "Open register": the drawer opens here, so the payment being taken isn't lost.
  const [openingDrawer, setOpeningDrawer] = useState(false);
  const { methods, method, setMethod, received, setReceived, receivedAmount, toCollect } = choice;
  const paidSoFar = orders.reduce((sum, o) => sum + paidAmount(o), 0);
  const billTotal = orders.reduce((sum, o) => sum + o.total, 0);

  // Cash handed over: the exact amount, then round notes above it.
  const exact = Math.ceil(toCollect);
  const quickCash = [
    exact,
    ...[100, 500, 1000, 2000]
      .map((note) => Math.ceil(toCollect / note) * note)
      .filter((v, i, all) => v > exact && all.indexOf(v) === i),
  ].slice(0, 4);

  const summary = [
    t('adminPayments.collect.summary.bill', { amount: format(billTotal) }),
    paidSoFar > 0 && t('adminPayments.collect.summary.paid', { amount: format(paidSoFar) }),
    choice.left > 0 && t('adminPayments.collect.summary.left', { amount: format(choice.left) }),
  ].filter(Boolean);

  // Why Collect waits: seen without scrolling on a phone. A split payment has it at its end, by the
  // way being chosen.
  const drawerClosed = choice.cashBlocked && (
    <>
      <Banner
        tone="warn"
        icon="lock"
        live="polite"
        action={
          can('cash.manage') &&
          !openingDrawer && (
            <Button size="sm" variant="secondary" onClick={() => setOpeningDrawer(true)}>
              {t('adminPayments.register.open')}
            </Button>
          )
        }
      >
        <strong>{t('adminPayments.register.closed')}</strong>
        <br />
        {t('adminPayments.register.closedBody')}
      </Banner>
      {openingDrawer && (
        <div
          className={styles.openDrawer}
          // Taller than what's left of a small screen: brought into view as it opens.
          ref={(node) => node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
        >
          <OpenDrawerFields id="collect-open-drawer" lastCounted={choice.lastCounted} />
        </div>
      )}
    </>
  );

  return (
    <div className={styles.form}>
      <section className={styles.hero} aria-labelledby="collect-amount">
        <div className={styles.heroTop}>
          <p id="collect-amount" className={styles.heroLabel}>
            {t('adminPayments.collect.toCollect')}
          </p>
          <button
            type="button"
            className={cx(styles.billToggle, styles.narrowOnly)}
            aria-expanded={showBill}
            aria-controls="collect-bill"
            onClick={() => setShowBill((open) => !open)}
          >
            <Icon name="receipt" size="xs" />
            {showBill ? t('adminPayments.collect.hideBill') : t('adminPayments.collect.viewBill')}
            <Icon name="chevd" size="xs" className={cx(styles.billChev, showBill && styles.open)} />
          </button>
        </div>
        <p className={styles.heroAmount} aria-live="polite">
          {format(toCollect)}
        </p>
        <p className={styles.heroMeta}>{summary.join(' · ')}</p>
        {choice.deposit && (
          <label className={styles.depositRow}>
            <input
              type="checkbox"
              checked={choice.deposit.on}
              onChange={(event) => choice.setUseDeposit(event.target.checked)}
            />
            <span>
              {t('adminPayments.collect.deposit', {
                id: choice.deposit.id,
                amount: format(choice.deposit.on ? choice.deposit.used : choice.deposit.amount),
              })}
              {choice.deposit.on && choice.deposit.after > 0 && (
                <>
                  {' '}
                  {t('adminPayments.collect.depositAfter', {
                    amount: format(choice.deposit.after),
                  })}
                </>
              )}
            </span>
          </label>
        )}

        {showBill && (
          <div id="collect-bill" className={cx(styles.bill, styles.narrowOnly)}>
            <BillBreakdown orders={orders} choice={choice} />
          </div>
        )}
      </section>

      {choice.rows ? (
        <PaymentPartsFields choice={choice} />
      ) : (
        <>
          {drawerClosed}
          <RadioTiles<AtTableMethodKey>
            name="collect-method"
            legend={t('adminPayments.collect.method')}
            value={method}
            onChange={setMethod}
            compact
            singleLine
            choices={methods.map((m) => ({ id: m, label: methodName(m), icon: methodIcon(m) }))}
          />
          <ShowQrButton
            method={method}
            amount={toCollect}
            collect={{ ready: choice.ready, submit: onCollect }}
          />

          {method === 'cash' && toCollect > 0 && (
            <section className={styles.block}>
              <AmountInput
                id="collect-received"
                label={t('adminPayments.collect.cashReceived')}
                symbol={region.currency.symbol}
                value={received}
                onChange={setReceived}
                hint={receivedAmount === null ? t('adminPayments.collect.cashHint') : undefined}
              />
              <div
                className={styles.quick}
                role="group"
                aria-label={t('adminPayments.collect.cashReceived')}
              >
                {quickCash.map((value, index) => (
                  <button
                    key={value}
                    type="button"
                    className={styles.quickButton}
                    aria-pressed={receivedAmount === value}
                    onClick={() => setReceived(String(value))}
                  >
                    {index === 0 ? t('adminPayments.collect.exact') : format(value)}
                  </button>
                ))}
              </div>
              {choice.short && (
                // Handed over less than the bill: one tap leaves the rest, as no change.
                <div className={styles.shortPanel} role="status">
                  <span>
                    {t('adminPayments.collect.short', { amount: format(choice.shortBy) })}
                  </span>
                  <span className={styles.shortActions}>
                    {choice.withParts && methods.length > 1 && (
                      // The usual case: the guest pays the rest by UPI or card.
                      <button
                        type="button"
                        className={styles.shortLeave}
                        onClick={choice.parts.start}
                      >
                        {t('adminPayments.parts.payRest', { amount: format(choice.shortBy) })}
                      </button>
                    )}
                    {choice.canLeave && (
                      <button
                        type="button"
                        className={cx(styles.shortLeave, choice.withParts && styles.shortAlt)}
                        onClick={choice.leaveShort}
                      >
                        {t('adminPayments.collect.leaveShort', { amount: format(choice.shortBy) })}
                      </button>
                    )}
                  </span>
                </div>
              )}
              {choice.change !== null &&
                choice.change > 0 &&
                (choice.tip > 0 ? (
                  // The guest let the restaurant keep the change: a tip on the payment.
                  <div className={cx(styles.change, styles.kept)} role="status">
                    <span>
                      {t('adminPayments.collect.tipKept', { amount: format(choice.tip) })}
                    </span>
                    <button
                      type="button"
                      className={styles.changeLink}
                      onClick={() => choice.setKeepChange(false)}
                    >
                      {t('adminPayments.collect.giveChange')}
                    </button>
                  </div>
                ) : (
                  <div className={styles.change} role="status">
                    <span className={styles.changeAmount}>
                      {t('adminPayments.collect.change')}
                      <strong>{format(choice.change)}</strong>
                    </span>
                    <button
                      type="button"
                      className={styles.keepTip}
                      onClick={() => choice.setKeepChange(true)}
                    >
                      {t('adminPayments.collect.keepTip', { amount: format(choice.change) })}
                    </button>
                  </div>
                ))}
            </section>
          )}

          {choice.withParts && takesProof(method) && toCollect > 0 && (
            <ProofPicker
              id="collect-proofs"
              photos={choice.proofs.photosOf(choice.single)}
              onAdd={(files) => choice.proofs.add(choice.single, files)}
              onRemove={(photo) => choice.proofs.remove(choice.single, photo)}
            />
          )}
          {choice.withParts && toCollect > 0 && methods.length > 1 && (
            <button type="button" className={styles.splitOpen} onClick={choice.parts.start}>
              <span className={styles.splitIcon} aria-hidden="true">
                <Icon name="swap" size="sm" />
              </span>
              <span className={styles.splitText}>
                <strong>{t('adminPayments.parts.start')}</strong>
                <span>{t('adminPayments.parts.startHint')}</span>
              </span>
              <Icon name="chev" size="xs" className={styles.splitChev} />
            </button>
          )}
          {choice.withParts && toCollect > 0 && (
            <div
              className={styles.evenly}
              role="group"
              aria-label={t('adminPayments.parts.evenly')}
            >
              <span className={styles.evenlyLabel}>{t('adminPayments.parts.evenly')}</span>
              {EVEN_SPLITS.map((ways) => (
                <button
                  key={ways}
                  type="button"
                  className={styles.quickButton}
                  aria-label={t('adminPayments.parts.evenlyLabel', { count: ways })}
                  onClick={() => choice.parts.splitEvenly(ways)}
                >
                  {t('adminPayments.parts.evenlyWays', { count: ways })}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {choice.rows && drawerClosed}
    </div>
  );
}

/**
 * The bill being paid, as the receipt lists it: each order's items (what's charged), every
 * charge on it and its total, then what's been paid, what's left and what's to collect. Beside
 * the form on a wide screen; behind "View bill" on a phone.
 */
export function BillBreakdown({
  orders,
  choice,
}: {
  orders: readonly Order[];
  choice: CollectChoice;
}) {
  const t = useContent('common');
  const cart = useContent('cart');
  const { region, money } = useAdminWorkspace();
  const { amount: format } = usePaymentText();
  const paidSoFar = orders.reduce((sum, o) => sum + paidAmount(o), 0);
  const several = orders.length > 1;
  return (
    <>
      {orders.map((order) => (
        <Fragment key={order.id}>
          {several && (
            <p className={styles.billOrder}>
              {t('adminPayments.collect.orderLine', { order: order.id, name: order.customerName })}
            </p>
          )}
          <ul className={styles.billItems}>
            {/* Only what's charged: what the kitchen couldn't make is off the bill. */}
            {order.items
              .filter((item) => item.quantity > 0)
              .map((item, index) => (
                <li key={`${item.dishSlug}-${index}`} className={styles.billItem}>
                  <span className={styles.billItemName}>
                    {item.name}
                    <DishStation items={order.items} item={item} />
                    {item.variant && <span className={styles.billItemVariant}>{item.variant}</span>}
                  </span>
                  <span className={styles.billItemQty}>×{item.quantity}</span>
                  <span className={styles.billItemAmount}>
                    {format(item.unitPrice * item.quantity)}
                  </span>
                </li>
              ))}
          </ul>
          <SumRows
            rows={[
              ...billRows(orderBill(order, region), { t: cart, money, tax: region.tax }).map(
                ([label, value]) => ({ label, value }),
              ),
              {
                label: several
                  ? t('adminPayments.receipt.orderTotal')
                  : t('adminPayments.receipt.total'),
                value: format(order.total),
                tone: 'total' as const,
              },
            ]}
          />
        </Fragment>
      ))}
      {(paidSoFar > 0 || choice.left > 0) && (
        <SumRows
          rows={[
            ...(paidSoFar > 0
              ? [
                  {
                    label: t('adminPayments.collect.paidSoFar'),
                    value: format(-paidSoFar),
                    tone: 'ok' as const,
                  },
                ]
              : []),
            ...(choice.left > 0
              ? [
                  {
                    label: t('adminPayments.collect.leftRow'),
                    value: format(-choice.left),
                    tone: 'muted' as const,
                  },
                ]
              : []),
            {
              label: t('adminPayments.collect.toCollect'),
              value: format(choice.toCollect),
              tone: 'total' as const,
            },
          ]}
        />
      )}
    </>
  );
}

/**
 * Leave part of the bill unpaid, with why: a round amount to take instead (₹471 → ₹470, ₹450,
 * ₹400) or an amount to leave. Opened from the bill's options; Cancel takes it back.
 */
export function LeaveCard({ choice }: { choice: CollectChoice }) {
  const t = useContent('common');
  const { region } = useAdminWorkspace();
  const { amount: format } = usePaymentText();
  const { due, toCollect } = choice;
  // Round amounts to take instead (₹471 → ₹470, ₹450, ₹400), each leaving the rest.
  const roundTakes = [10, 50, 100]
    .map((unit) => Math.floor(due / unit) * unit)
    .filter((take, i, all) => take > 0 && take < due && all.indexOf(take) === i)
    .slice(0, 3);
  return (
    <section className={styles.leaveCard} aria-labelledby="collect-leave-title">
      <div className={styles.leaveHead}>
        <h3 id="collect-leave-title" className={styles.leaveTitle}>
          {t('adminPayments.collect.leave')}
        </h3>
        <button type="button" className={styles.leaveCancel} onClick={choice.stopLeaving}>
          {t('adminPayments.collect.leaveCancel')}
        </button>
      </div>
      {roundTakes.length > 0 && (
        <div
          className={styles.takes}
          role="group"
          aria-label={t('adminPayments.collect.takeInstead')}
        >
          {roundTakes.map((take) => (
            <button
              key={take}
              type="button"
              className={styles.take}
              aria-pressed={choice.leaveAmount === due - take}
              onClick={() => choice.leaveOf(due - take, 'noChange')}
            >
              <strong>{t('adminPayments.collect.take', { amount: format(take) })}</strong>
              <span>{t('adminPayments.collect.summary.left', { amount: format(due - take) })}</span>
            </button>
          ))}
        </div>
      )}
      <AmountInput
        id="collect-leave"
        label={t('adminPayments.collect.leaveAmount')}
        symbol={region.currency.symbol}
        value={choice.leave}
        onChange={choice.setLeave}
        compact
        error={
          choice.leaveTooMuch
            ? t('adminPayments.collect.leaveTooMuch', { amount: format(due) })
            : undefined
        }
        hint={toCollect === 0 && choice.left > 0 ? t('adminPayments.collect.leaveAll') : undefined}
      />
      <div className={styles.reasons} role="radiogroup" aria-labelledby="collect-leave-why">
        <p id="collect-leave-why" className={styles.reasonsLabel}>
          {t('adminPayments.collect.leaveReason')}
          {choice.leaveAmount !== null && choice.leaveReason === null && (
            <span className={styles.reasonsHint}>{t('adminPayments.collect.leaveReasonHint')}</span>
          )}
        </p>
        <div className={styles.quick}>
          {WAIVE_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={choice.leaveReason === r}
              className={styles.quickButton}
              onClick={() => choice.setLeaveReason(r)}
            >
              {t(`adminPayments.entry.waiveReasons.${r}`)}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** "(Bar)" after a dish on the bill being collected, when the order goes to several stations. */
function DishStation({ items, item }: { items: Order['items']; item: Order['items'][number] }) {
  const text = useDishStation(items)(item);
  return text ? <span className={styles.billItemStation}> {text}</span> : null;
}
