'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useIngredients, useInventoryStock, useSuppliers } from '@/api/hooks';
import { useSavePurchaseOrder } from '@/api/mutations';
import { Button, Icon, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { INVENTORY_READERS } from '@/lib/adminNav';
import { measureInput, newEntryId, parseCost, parseQuantity, quantityText } from '@/lib/inventory';
import { editableLines, lowSuggestions } from '@/lib/purchasingFlow';
import type { OrderLineInput, PurchaseOrder, SupplierItemView } from '@/types/purchasing';
import { InfoTip } from '../inventory/InfoTip';
import { NewIngredientButton } from '../inventory/NewIngredientButton';
import { draftKey } from '../inventory/draftKey';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { NewSupplierButton } from './NewSupplierButton';
import { OrderExtras } from './OrderExtras';
import { OrderItems } from './OrderItems';
import { OrderWhen } from './OrderWhen';
import { blankExtra, extraProblem, type Extra } from './extraItems';
import { usePurchasingText } from './usePurchasingText';
import { useSendOrder } from './useSendOrder';
import styles from './Purchasing.module.css';

/**
 * A new order, or one not sent yet changed. Pick the supplier; their items are listed (search
 * them) with what's in stock, the pack, the last price and, for what's low, how many to order
 * ("Fill what's low" fills them all). Anything else is added by hand. When it's due (Today,
 * Tomorrow or a date), a note, and under More options the tax and prices. A running total;
 * Save, or Save and send on WhatsApp (sent at once when no approval is needed).
 */
export function OrderEditor({
  order,
  supplierId: chosenSupplier,
  onDone,
  frame,
}: {
  order?: PurchaseOrder;
  /** A new order from a supplier's card: that supplier, chosen already. */
  supplierId?: string;
  onDone: () => void;
  /** Puts the form, and its total and buttons, in the dialog (they stay in its footer). */
  frame: (body: ReactNode, footer?: ReactNode) => ReactNode;
}) {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const text = usePurchasingText();
  const { showToast } = useToast();
  const save = useSavePurchaseOrder();
  const { send } = useSendOrder();
  const seesStock = can(...INVENTORY_READERS);
  const suppliers = useSuppliers(branch.id).data?.suppliers;
  const ingredientsQuery = useIngredients(branch.id);
  const ingredients = ingredientsQuery.data?.ingredients ?? [];
  const stock = useInventoryStock(branch.id, seesStock).data?.items;
  const [supplierId, setSupplierId] = useState(order?.supplier.id ?? chosenSupplier ?? '');
  const supplier = suppliers?.find((s) => s.id === supplierId);
  const catalog = useMemo(() => supplier?.items ?? [], [supplier]);
  const inCatalog = new Set(catalog.map((i) => i.ingredientId));
  const [expectedOn, setExpectedOn] = useState(order?.expectedOn ?? '');
  const [note, setNote] = useState(order?.note ?? '');
  // An order being changed fills these in once its supplier and ingredients are read (below).
  const [qty, setQty] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<Extra[]>([]);
  const [tax, setTax] = useState(() => {
    const rate = order?.lines.find((l) => l.taxRate > 0)?.taxRate;
    return rate ? String(rate) : '';
  });
  const [more, setMore] = useState(Boolean(tax));
  const [search, setSearch] = useState('');
  const [tried, setTried] = useState(false);
  // A new order sent twice (a lost answer) is still one order.
  const [entryId] = useState(newEntryId);

  // An order being changed, item by item in the pack it was ordered in: the supplier's usual
  // pack on their list, any other as an item by hand (lib/purchasingFlow › editableLines). Once.
  const [seeded, setSeeded] = useState(!order);
  if (!seeded && order && suppliers && ingredientsQuery.data) {
    setSeeded(true);
    const { listed, extras: byHand } = editableLines(
      order.lines,
      suppliers.find((s) => s.id === order.supplier.id)?.items ?? [],
      ingredients,
    );
    setQty(Object.fromEntries(listed.map((l) => [l.ingredientId, quantityText(l.quantity)])));
    setPrices(
      Object.fromEntries(
        listed.flatMap((l) => (l.price !== undefined ? [[l.ingredientId, String(l.price)]] : [])),
      ),
    );
    setExtras(
      byHand.map((e) => ({
        key: draftKey(),
        ingredientId: e.ingredientId,
        measure: e.measure,
        quantity: quantityText(e.quantity),
        price: e.price !== undefined ? String(e.price) : '',
      })),
    );
  }

  const suggested = useMemo(
    () => (stock ? lowSuggestions(catalog, stock) : new Map<string, number>()),
    [catalog, stock],
  );
  // A new order starts with what's low filled in, once per supplier chosen (changed freely).
  const [filledFor, setFilledFor] = useState('');
  if (!order && supplier && stock && filledFor !== supplier.id) {
    setFilledFor(supplier.id);
    if (suggested.size > 0) {
      setQty((all) => ({
        ...Object.fromEntries([...suggested].map(([id, packs]) => [id, quantityText(packs)])),
        ...all,
      }));
    }
  }

  const priceOf = (item: SupplierItemView) => {
    const typed = prices[item.ingredientId];
    return typed?.trim() ? parseCost(typed) : (item.price ?? null);
  };
  const chosen = catalog.filter((i) => (parseQuantity(qty[i.ingredientId] ?? '') ?? 0) > 0);
  const extraProblems = extras.map(extraProblem);
  const taxRate = tax.trim() ? parseCost(tax) : 0;
  const taxBad = taxRate === null || (taxRate ?? 0) > 100;
  const subtotal =
    chosen.reduce(
      (sum, i) => sum + (parseQuantity(qty[i.ingredientId] ?? '') ?? 0) * (priceOf(i) ?? 0),
      0,
    ) +
    extras.reduce(
      (sum, e) => sum + (parseQuantity(e.quantity) ?? 0) * (parseCost(e.price) ?? 0),
      0,
    );
  const lineCount = chosen.length + extras.length;
  const ready =
    Boolean(supplierId) && lineCount > 0 && extraProblems.every((p) => p === null) && !taxBad;
  const phone = supplier?.phone?.replace(/\D/g, '');

  const fillLow = () =>
    setQty((all) => {
      const next = { ...all };
      for (const [id, packs] of suggested) next[id] = quantityText(packs);
      return next;
    });

  const submit = (sendNow: boolean) => {
    setTried(true);
    if (!ready) return;
    // Opened from the tap, so the browser lets it open; pointed at WhatsApp once saved.
    const win = sendNow && phone ? window.open('about:blank', '_blank') : null;
    const rate = taxRate && taxRate > 0 ? { taxRate } : {};
    const body = {
      ...(order ? {} : { entryId }),
      supplierId,
      ...(expectedOn ? { expectedOn } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      lines: [
        ...chosen.map<OrderLineInput>((i) => ({
          ingredientId: i.ingredientId,
          quantity: parseQuantity(qty[i.ingredientId] ?? '') ?? 0,
          ...(prices[i.ingredientId]?.trim()
            ? { price: parseCost(prices[i.ingredientId] ?? '') ?? 0 }
            : {}),
          ...rate,
        })),
        ...extras.map<OrderLineInput>((e) => ({
          ingredientId: e.ingredientId,
          ...measureInput(e.measure),
          quantity: parseQuantity(e.quantity) ?? 0,
          ...(e.price.trim() ? { price: parseCost(e.price) ?? 0 } : {}),
          ...rate,
        })),
      ],
    };
    save.mutate(
      { branchId: branch.id, ...(order ? { id: order.id } : {}), body },
      {
        onSuccess: (saved) => {
          if (sendNow && saved.status === 'approved') {
            send(saved, 'whatsApp', win);
          } else {
            win?.close();
            showToast(
              saved.status === 'draft'
                ? t('adminPurchasing.orders.savedForApproval', {
                    number: text.ref('order', saved.number),
                  })
                : t('adminPurchasing.orders.saved', { number: text.ref('order', saved.number) }),
              { tone: 'success' },
            );
          }
          onDone();
        },
        onError: (error) => {
          win?.close();
          showToast(
            isApiError(error, 'po_not_editable')
              ? t('adminPurchasing.errors.notEditable')
              : failedMessage(t, error, t('adminInventory.errors.failed')),
            { tone: 'error' },
          );
        },
      },
    );
  };

  if (!suppliers || !seeded) {
    return frame(
      <p className={styles.muted} aria-busy="true">
        {t('adminInventory.loading')}
      </p>,
    );
  }
  if (suppliers.length === 0) {
    return frame(
      <div className={styles.empty}>
        <Icon name="store" size="md" />
        <p>{t('adminPurchasing.orders.noSuppliers')}</p>
      </div>,
    );
  }

  const footer = supplier ? (
    <div className={styles.editorFoot}>
      <p className={styles.runningTotal}>
        <span>{t.plural('adminPurchasing.orders.lineCount', lineCount)}</span>
        <strong>
          {subtotal > 0
            ? t('adminPurchasing.orders.estimate', {
                total: text.money(subtotal * (1 + (taxRate ?? 0) / 100)),
              })
            : '—'}
        </strong>
      </p>
      <div className={styles.footButtons}>
        <Button
          variant={phone && can('purchase.manage') ? 'secondary' : 'primary'}
          iconStart="check"
          loading={save.isPending}
          onClick={() => submit(false)}
        >
          {order ? t('adminPurchasing.orders.save') : t('adminPurchasing.orders.saveOnly')}
        </Button>
        {phone && (
          <Button iconStart="whatsapp" loading={save.isPending} onClick={() => submit(true)}>
            {t('adminPurchasing.orders.saveAndSend')}
          </Button>
        )}
      </div>
    </div>
  ) : undefined;

  return frame(
    <div className={styles.editor}>
      <section className={styles.editorBlock}>
        <Select
          id="po-supplier"
          searchable
          label={t('adminPurchasing.orders.supplierQuestion')}
          value={supplierId}
          disabled={Boolean(order)}
          error={tried && !supplierId ? t('adminPurchasing.orders.pickSupplier') : undefined}
          onChange={(event) => {
            setSupplierId(event.target.value);
            setQty({});
            setPrices({});
          }}
        >
          <option value="" disabled>
            {t('adminPurchasing.orders.pickSupplier')}
          </option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        {!order && (
          <NewSupplierButton
            className={styles.addExtra}
            onAdded={(s) => {
              setSupplierId(s.id);
              setQty({});
              setPrices({});
            }}
          />
        )}
      </section>

      {supplier && (
        <section className={styles.editorBlock} aria-labelledby="po-items">
          <div className={styles.blockHead}>
            <h3 id="po-items" className={styles.blockTitle}>
              {t('adminPurchasing.orders.whatToOrder')}
              <InfoTip label={t('adminInventory.tips.label')}>
                {t('adminPurchasing.tips.suggested')}
              </InfoTip>
            </h3>
            {suggested.size > 0 && (
              <Button size="sm" variant="secondary" iconStart="sparkle" onClick={fillLow}>
                {t.plural('adminPurchasing.orders.fillLow', suggested.size)}
              </Button>
            )}
          </div>
          {catalog.length === 0 ? (
            <p className={styles.note}>
              <Icon name="info" size="xs" />
              {t('adminPurchasing.orders.noCatalog')}
            </p>
          ) : (
            <OrderItems
              catalog={catalog}
              stock={stock}
              suggested={suggested}
              search={search}
              onSearch={setSearch}
              qty={qty}
              onQty={setQty}
              prices={prices}
              onPrices={setPrices}
              priceOf={priceOf}
              showPrices={more}
            />
          )}

          <OrderExtras
            extras={extras}
            onExtras={setExtras}
            problems={tried ? extraProblems : null}
            ingredients={ingredients}
            inCatalog={inCatalog}
          />
          <Button
            variant="ghost"
            size="sm"
            iconStart="plus"
            className={styles.addExtra}
            onClick={() => setExtras((all) => [...all, blankExtra()])}
          >
            {t('adminPurchasing.orders.addExtra')}
          </Button>
          <NewIngredientButton
            className={styles.addExtra}
            onAdded={(i) => setExtras((all) => [...all, blankExtra(i.id)])}
          />
          {tried && lineCount === 0 && (
            <p className={styles.error} role="alert">
              {t('adminPurchasing.orders.nothingChosen')}
            </p>
          )}
        </section>
      )}

      {supplier && (
        <OrderWhen
          expectedOn={expectedOn}
          onExpectedOn={setExpectedOn}
          note={note}
          onNote={setNote}
          more={more}
          onMore={setMore}
          tax={tax}
          onTax={setTax}
          taxBad={taxBad}
        />
      )}
    </div>,
    footer,
  );
}
