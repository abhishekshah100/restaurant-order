'use client';

import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Icon, Input, OptionRow, QuantityStepper, Textarea, VegMark } from '@/components/ui';
import { lineVeg } from '@/lib/vegMarks';
import { describeInstructions, describeOptionsShort, type CartLineLabels } from '@/lib/cartLine';
import { keptAtMost, keptNote, partsTotal, type KeptRow, type RowDiscount } from '@/lib/keptPrices';
import type { MenuCatalog } from '@/lib/menu';
import type { Bill } from '@/lib/pricing';
import type { CartLine } from '@/types/cart';
import type { AppliedOffer, ManualDiscount } from '@/types/promotion';
import { discountWords, keptWords } from '@/hooks/useCartLineLabels';
import { BillSummary, billRows } from '../../cart/PriceSummary';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { PadTarget } from './padTarget';
import { PadPrice } from './PadMenu';
import styles from './OrderPad.module.css';

/** The order being changed has a discount or a promo code on its whole bill. */
const billDiscounted = (target: PadTarget) =>
  target.kind === 'edit' &&
  (target.order.promoCode !== undefined ||
    (target.order.discounts ?? []).some((d) => d.kind === 'manual' && d.scope === 'bill'));

/**
 * The pad before it's sent: who it's for (a new order, a counter sale), each line with its choices and a
 * stepper (down to 0 takes it off), a note for the kitchen and the bill: the item total, service
 * charge, taxes (CGST and SGST, or VAT) and round off, as the guest's cart lists them, and the
 * total. An offer on (happy hour) shows on each line it covers (its price, the menu price struck
 * through) and on the bill as a discount, as the server will take it off. Changing a round, a dish
 * that keeps the price it was ordered at says so when the menu's is another now, and so does one
 * with a discount staff gave, or one sold out since (it can stay, not more of it); it's said when the change takes that discount off.
 */
export function PadReview({
  target,
  menu,
  labels,
  rows,
  discounts,
  bill,
  onQuantity,
  removed,
  onAddMore,
  guest,
  onGuest,
  kitchenNote,
  onKitchenNote,
  details,
  shortBy,
  printTickets,
  notice,
}: {
  target: PadTarget;
  menu: MenuCatalog;
  labels: CartLineLabels;
  /** The lines with the offer on each (happy hour) and what makes up their price, and their bill. */
  rows: readonly KeptRow<CartLine & { offer?: AppliedOffer }>[];
  /** Discounts staff gave on the round's dishes: each row's, and those that come off. */
  discounts: { rows: RowDiscount[][]; off: ManualDiscount[] };
  bill: Bill;
  onQuantity: (key: string, quantity: number) => void;
  /** Dishes on the round that can't be ordered now, so they come off. */
  removed: readonly string[];
  /** Back to the menu to add more dishes. */
  onAddMore: () => void;
  guest: string;
  onGuest: (name: string) => void;
  kitchenNote: string;
  /** Missing when nothing goes to the kitchen (a counter sale given at once): no note for it. */
  onKitchenNote?: ((note: string) => void) | undefined;
  /** A phone order's customer, pickup or address and payment, above the items. */
  details?: ReactNode;
  /** How far the items are from the minimum order (a phone order), in words. */
  shortBy?: string | undefined;
  /** Print the station tickets on this device when sent (kept on the device). */
  printTickets?: { on: boolean; onChange: (on: boolean) => void };
  /** Why the pad changed what it's for (the bill was paid meanwhile), above everything. */
  notice?: string | undefined;
}) {
  const t = useContent('common');
  const cart = useContent('cart');
  const { region, money } = useAdminWorkspace();

  return (
    <div className={styles.review}>
      {notice && (
        <p className={styles.removed} role="status">
          {notice}
        </p>
      )}
      {details}
      {(target.kind === 'new' || target.kind === 'counter') && (
        <Input
          id="pad-guest"
          label={t('adminOrderPad.guest.label')}
          optional
          autoComplete="off"
          maxLength={60}
          placeholder={
            target.kind === 'new'
              ? t('adminOrderPad.guest.placeholder', { table: target.table })
              : t('adminOrderPad.counter.walkIn')
          }
          value={guest}
          onChange={(event) => onGuest(event.target.value)}
        />
      )}

      {removed.length > 0 && (
        <p className={styles.removed}>
          {t('adminOrderPad.removed', { items: removed.join(', ') })}
        </p>
      )}

      {discounts.off.length > 0 && (
        <p className={styles.removed} role="status">
          {t('adminOrderPad.discountOff', {
            items: [...new Set(discounts.off.map((d) => d.item?.name))].join(', '),
          })}
        </p>
      )}

      {rows.length > 0 ? (
        <ul className={styles.lines}>
          {rows.map((row, index) => {
            const { line } = row;
            const dish = menu.getDish(line.dishSlug);
            if (!dish) return null;
            const options = describeOptionsShort(dish, line, labels);
            const note = describeInstructions(line);
            const kept = keptNote(row);
            const most = keptAtMost(row, dish);
            const { price, was } = partsTotal(row.parts);
            const given = discounts.rows[index] ?? [];
            const givenMinor = given.reduce((sum, d) => sum + d.amountMinor, 0);
            return (
              <li key={line.key} className={styles.line}>
                <VegMark veg={lineVeg(dish, line.variantId)} className={styles.veg} />
                <span className={styles.lineText}>
                  <span className={styles.dishName}>{dish.name}</span>
                  {options && <span className={styles.lineOptions}>{options}</span>}
                  {note && <span className={styles.lineNote}>{note}</span>}
                  {kept && (
                    <span className={styles.lineOptions}>{keptWords(kept, cart, money)}</span>
                  )}
                  {most !== undefined && (
                    <span className={styles.lineOptions}>{cart('line.soldOut')}</span>
                  )}
                  {given.map((d) => (
                    <span key={d.discount.id} className={styles.lineOptions}>
                      {discountWords(d, line.quantity, cart, money)}
                    </span>
                  ))}
                </span>
                <span className={styles.lineEnd}>
                  <QuantityStepper
                    value={line.quantity}
                    min={0}
                    max={most}
                    size="sm"
                    itemName={dish.name}
                    onChange={(next) => onQuantity(line.key, next)}
                  />
                  <span className={styles.linePrice}>
                    <PadPrice
                      price={Math.max(0, price - givenMinor / region.currency.minorUnit)}
                      was={was}
                    />
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.none}>{t('adminOrderPad.empty')}</p>
      )}

      <button type="button" className={styles.addMore} onClick={onAddMore}>
        <Icon name="plus" size="xs" />
        {t('adminOrderPad.addMore')}
      </button>

      {onKitchenNote && (
        <Textarea
          id="pad-kitchen-note"
          label={t('adminOrderPad.kitchenNote.label')}
          optional
          rows={2}
          placeholder={t('adminOrderPad.kitchenNote.placeholder')}
          value={kitchenNote}
          onChange={(event) => onKitchenNote(event.target.value)}
        />
      )}

      {printTickets && (
        <OptionRow
          id="pad-print-tickets"
          type="checkbox"
          checked={printTickets.on}
          onChange={() => printTickets.onChange(!printTickets.on)}
          label={t('adminOrderPad.printTickets.label')}
          sub={t('adminOrderPad.printTickets.hint')}
        />
      )}

      {shortBy && (
        <p className={styles.removed} role="status">
          {shortBy}
        </p>
      )}

      {billDiscounted(target) && (
        <p className={styles.lineOptions}>{t('adminOrderPad.billDiscount')}</p>
      )}
      <BillSummary
        rows={billRows(bill, { t: cart, money, tax: region.tax })}
        totalLabel={t('adminOrderPad.total')}
        total={money.format(bill.total)}
      />
    </div>
  );
}
