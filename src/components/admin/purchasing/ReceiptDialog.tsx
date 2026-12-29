'use client';

import { useState } from 'react';
import { api } from '@/api/endpoints';
import { isApiError, isRemovedProof } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, usePurchaseOrders, useReceipt } from '@/api/hooks';
import { useConfirmPrices, useCreatePurchaseReturn, useSetSupplierBill } from '@/api/mutations';
import { Button, Dialog, Icon, Input, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminToken } from '@/hooks/useAdminSession';
import { cx } from '@/lib/cx';
import { newEntryId, parseCost, parseQuantity } from '@/lib/inventory';
import { billDraft, billInput, billProblems } from '@/lib/supplierPayments';
import type { Receipt, ReturnReason } from '@/types/purchasing';
import { hasFeature } from '@/lib/adminPlan';
import { DateInput } from '../DateInput';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { AcceptPriceButton } from './AcceptPriceButton';
import { PriceNote } from './PriceNote';
import { Qty } from './Qty';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';
import { RETURN_REASONS } from '@/lib/purchasingFlow';

/** How much of a delivered line can still go back: what came, less refused and returned. */
const leftOf = (l: Receipt['lines'][number]) => l.quantity - l.rejected - l.returned;

/**
 * Sending items back: for each item that can still go back, how many (up to what's left) and
 * why (reason chips), and a note. Saved as one return; the supplier's credit follows.
 */
function ReturnForm({ receipt, onDone }: { receipt: Receipt; onDone: () => void }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const text = usePurchasingText();
  const { showToast } = useToast();
  const create = useCreatePurchaseReturn();
  const [entryId] = useState(newEntryId);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, ReturnReason>>({});
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const chosen = receipt.lines.filter((l) => (parseQuantity(counts[l.id] ?? '') ?? 0) > 0);
  const tooMany = (l: Receipt['lines'][number]) =>
    (parseQuantity(counts[l.id] ?? '') ?? 0) > leftOf(l);
  const bad = chosen.some((l) => tooMany(l) || !reasons[l.id]);

  const submit = () => {
    setTried(true);
    if (chosen.length === 0 || bad) return;
    create.mutate(
      {
        branchId: branch.id,
        body: {
          entryId,
          receiptId: receipt.id,
          ...(note.trim() ? { note: note.trim() } : {}),
          lines: chosen.map((l) => ({
            receiptLineId: l.id,
            quantity: parseQuantity(counts[l.id] ?? '') ?? 0,
            reason: reasons[l.id] ?? 'other',
          })),
        },
      },
      {
        onSuccess: (saved) => {
          showToast(
            t('adminPurchasing.returns.done', { number: text.ref('return', saved.number) }),
            {
              tone: 'success',
            },
          );
          onDone();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'return_exceeds')
              ? t('adminPurchasing.errors.returnExceeds')
              : failedMessage(t, error, t('adminInventory.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };

  return (
    <section className={styles.billBox} aria-labelledby="return-title">
      <span id="return-title" className={styles.blockTitle}>
        {t('adminPurchasing.returns.title')}
      </span>
      <span className={styles.muted}>{t('adminPurchasing.returns.intro')}</span>
      <ul className={styles.items}>
        {receipt.lines
          .filter((l) => leftOf(l) > 0)
          .map((l) => {
            const n = parseQuantity(counts[l.id] ?? '') ?? 0;
            return (
              <li key={l.id} className={cx(styles.itemStack, n > 0 && styles.itemOn)}>
                <div className={styles.item}>
                  <span className={styles.itemText}>
                    <span className={styles.itemName}>{l.name}</span>
                    <span className={cx(styles.itemMeta, tooMany(l) && styles.lateText)}>
                      {t('adminPurchasing.returns.left', {
                        quantity: text.packs(leftOf(l), l.pack),
                      })}
                    </span>
                  </span>
                  <Qty
                    id={`return-${l.id}`}
                    label={t('adminPurchasing.returns.howMany', { item: l.name })}
                    less={t('adminPurchasing.orders.less', { item: l.name })}
                    more={t('adminPurchasing.orders.moreOf', { item: l.name })}
                    value={counts[l.id] ?? ''}
                    onChange={(v) => setCounts((all) => ({ ...all, [l.id]: v }))}
                  />
                </div>
                {n > 0 && (
                  <div className={cx(styles.reasons, styles.reasonsIn)}>
                    <span className={styles.reasonsLabel}>
                      {t('adminPurchasing.returns.why')}
                      {tried && !reasons[l.id] && (
                        <span className={styles.lateText}>
                          {' '}
                          · {t('adminPurchasing.returns.pickWhy')}
                        </span>
                      )}
                    </span>
                    {RETURN_REASONS.map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={styles.dayChip}
                        aria-pressed={reasons[l.id] === r}
                        onClick={() => setReasons((all) => ({ ...all, [l.id]: r }))}
                      >
                        {t(`adminPurchasing.returns.reasons.${r}`)}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
      </ul>
      <Textarea
        id="return-note"
        label={t('adminInventory.entry.note')}
        optional
        rows={2}
        maxLength={300}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      {tried && chosen.length === 0 && (
        <p className={styles.error} role="alert">
          {t('adminPurchasing.returns.nothingChosen')}
        </p>
      )}
      <div className={styles.footButtons}>
        <Button variant="secondary" onClick={onDone}>
          {t('adminPurchasing.returns.cancel')}
        </Button>
        <Button iconStart="back" loading={create.isPending} onClick={submit}>
          {t('adminPurchasing.returns.confirm')}
        </Button>
      </div>
    </section>
  );
}

/**
 * Prices to confirm (counted at the door without them) or put right: each item's price per pack,
 * with what was expected, and how far above it a typed one is; only what changed is saved.
 */
function PricesForm({
  receipt,
  alert,
  onDone,
}: {
  receipt: Receipt;
  alert: number | undefined;
  onDone: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const text = usePurchasingText();
  const { showToast } = useToast();
  const confirm = useConfirmPrices();
  const [prices, setPrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      receipt.lines.map((l) => [l.id, l.price !== undefined ? String(l.price) : '']),
    ),
  );
  const changed = receipt.lines.filter(
    (l) => l.pricePending || (parseCost(prices[l.id] ?? '') ?? l.price) !== l.price,
  );
  // Not a price: one still to confirm, or anything typed that isn't an amount.
  const priceBad = (l: Receipt['lines'][number]) =>
    parseCost(prices[l.id] ?? '') === null &&
    (l.pricePending || (prices[l.id] ?? '').trim() !== '');
  const valid = receipt.lines.every((l) => !priceBad(l));
  // Confirm was tapped: a wrong price says so under it.
  const [tried, setTried] = useState(false);
  return (
    <section className={styles.billBox} aria-labelledby="prices-title">
      <span id="prices-title" className={styles.blockTitle}>
        {t('adminPurchasing.receipts.prices')}
      </span>
      <span className={styles.muted}>{t('adminPurchasing.receipts.pricesIntro')}</span>
      <ul className={styles.items}>
        {receipt.lines.map((l) => (
          <li key={l.id} className={styles.item}>
            <span className={styles.itemText}>
              <span className={styles.itemName}>
                {l.name}
                {l.pricePending && (
                  <span className={styles.lowBadge}>{t('adminPurchasing.receipts.toConfirm')}</span>
                )}
              </span>
              <span className={styles.itemMeta}>
                {[
                  text.pack(l.pack),
                  l.expectedPrice !== undefined &&
                    t('adminPurchasing.receipts.expectedPrice', {
                      price: text.money(l.expectedPrice),
                    }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <PriceNote typed={prices[l.id] ?? ''} expected={l.expectedPrice} alert={alert} />
            </span>
            <Input
              id={`price-${l.id}`}
              label={t('adminPurchasing.receipts.pricePer', { pack: l.pack.name })}
              hideLabel
              inputMode="decimal"
              className={styles.priceInput}
              value={prices[l.id] ?? ''}
              error={tried && priceBad(l) ? t('adminPurchasing.suppliers.priceError') : undefined}
              onChange={(event) => setPrices((all) => ({ ...all, [l.id]: event.target.value }))}
            />
          </li>
        ))}
      </ul>
      <div className={styles.footButtons}>
        <Button variant="secondary" onClick={onDone}>
          {t('adminPurchasing.returns.cancel')}
        </Button>
        <Button
          iconStart="check"
          disabled={changed.length === 0 && valid}
          loading={confirm.isPending}
          onClick={() => {
            setTried(true);
            if (!valid) return;
            // The new prices start the form afresh: the promise still answers, for the message.
            void confirm
              .mutateAsync({
                branchId: branch.id,
                id: receipt.id,
                lines: changed.map((l) => ({
                  lineId: l.id,
                  price: parseCost(prices[l.id] ?? '') ?? 0,
                })),
              })
              .then(
                () => {
                  showToast(t('adminPurchasing.receipts.pricesSaved'), { tone: 'success' });
                  onDone();
                },
                (error: unknown) =>
                  showToast(failedMessage(t, error, t('adminInventory.errors.failed')), {
                    tone: 'error',
                  }),
              );
          }}
        >
          {t('adminPurchasing.receipts.confirmPrices')}
        </Button>
      </div>
    </section>
  );
}

/** The bill as its paper says: the total, the day to pay it, its number and date. */
function BillForm({ receipt, onDone }: { receipt: Receipt; onDone: () => void }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const text = usePurchasingText();
  const { showToast } = useToast();
  const save = useSetSupplierBill();
  const [draft, setDraft] = useState(() => billDraft(receipt));
  const [tried, setTried] = useState(false);
  const set = (change: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...change }));
  const problems = billProblems(draft);
  const submit = () => {
    setTried(true);
    if (problems.total) return;
    const body = billInput(draft, receipt);
    if (!body) {
      onDone();
      return;
    }
    save.mutate(
      { branchId: branch.id, id: receipt.id, body },
      {
        onSuccess: () => {
          showToast(t('adminPurchasing.receipts.billSaved'), { tone: 'success' });
          onDone();
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminInventory.errors.failed')), { tone: 'error' }),
      },
    );
  };
  return (
    <section className={styles.billBox} aria-labelledby="bill-title">
      <span id="bill-title" className={styles.blockTitle}>
        {t('adminPurchasing.receipts.billTitle')}
      </span>
      <span className={styles.muted}>{t('adminPurchasing.receipts.billIntro')}</span>
      <div className={styles.billRow}>
        <Input
          id="bill-total"
          label={t('adminPurchasing.receipts.billTotal')}
          optional
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          hint={t('adminPurchasing.receipts.billTotalHint', {
            amount: text.money((receipt.total ?? 0) + (receipt.tax ?? 0)),
          })}
          value={draft.total}
          error={tried && problems.total ? t('adminPurchasing.receipts.billTotalError') : undefined}
          onChange={(event) => set({ total: event.target.value.replace(/[^\d.]/g, '') })}
        />
        <DateInput
          id="bill-due"
          label={t('adminPurchasing.receipts.dueOn')}
          optional
          hint={t('adminPurchasing.receipts.dueOnHint')}
          value={draft.dueOn}
          onChange={(event) => set({ dueOn: event.target.value })}
        />
      </div>
      <div className={styles.billRow}>
        <Input
          id="bill-number"
          label={t('adminPurchasing.receipts.invoice')}
          optional
          maxLength={40}
          value={draft.invoiceNumber}
          onChange={(event) => set({ invoiceNumber: event.target.value })}
        />
        <DateInput
          id="bill-date"
          label={t('adminPurchasing.receipts.invoiceDate')}
          optional
          value={draft.invoiceDate}
          onChange={(event) => set({ invoiceDate: event.target.value })}
        />
      </div>
      <div className={styles.footButtons}>
        <Button variant="secondary" onClick={onDone}>
          {t('adminPurchasing.returns.cancel')}
        </Button>
        <Button iconStart="check" loading={save.isPending} onClick={submit}>
          {t('adminPurchasing.receipts.saveBill')}
        </Button>
      </div>
    </section>
  );
}

/**
 * One delivery: from whom, against which order, when and who took it in, the bill's number and
 * photo; each item with what came, what was refused (and why) and sent back, its price (flagged
 * when far above what was expected, or still to confirm); the total. Managers confirm or correct
 * prices (opened by itself while some are to confirm), accept a raised one (it then says by whom,
 * and what was expected) and send items back; where supplier payments are tracked, its bill
 * (total, day to pay) too.
 */
export function ReceiptDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useContent('common');
  const { branch, can, clock } = useAdminWorkspace();
  const token = useAdminToken();
  const { showToast } = useToast();
  const text = usePurchasingText();
  const receipt = useReceipt(branch.id, id).data;
  const manage = can('purchase.manage');
  // Where supplier payments are tracked, its bill can be put right.
  const settings = usePurchaseOrders(branch.id, {}).data;
  const tracked = settings?.paymentsFrom !== undefined;
  const setsBill = tracked && can('purchase.pay', 'purchase.manage');
  const [mode, setMode] = useState<'view' | 'prices' | 'return' | 'bill' | null>(null);
  const pending = receipt?.lines.some((l) => l.pricePending) ?? false;
  // Prices still to confirm: that's the job, so it opens on it.
  const shown = mode ?? (pending && manage ? 'prices' : 'view');
  // Sending goods back is Inventory Advanced.
  const canReturn =
    hasFeature(branch, 'inventoryAdvanced') && (receipt?.lines.some((l) => leftOf(l) > 0) ?? false);

  const viewPhoto = async (key: string) => {
    if (!token) return;
    try {
      const blob = await api.purchaseProof(token, branch.id, key);
      window.open(URL.createObjectURL(blob), '_blank', 'noopener');
    } catch (error) {
      // Deleted after the restaurant's time for keeping proof photos, or not loaded.
      showToast(
        t(
          isRemovedProof(error)
            ? 'adminPayments.proofs.removed'
            : 'adminPayments.proofs.loadFailed',
        ),
        { tone: 'error' },
      );
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      className={styles.orderDialog}
      title={receipt ? text.ref('delivery', receipt.number) : t('adminInventory.loading')}
      {...(receipt && (manage || setsBill) && shown === 'view'
        ? {
            footer: (
              <div className={styles.footButtons}>
                {setsBill && (
                  <Button variant="secondary" iconStart="pencil" onClick={() => setMode('bill')}>
                    {t('adminPurchasing.receipts.bill')}
                  </Button>
                )}
                {manage && (
                  <Button variant="secondary" iconStart="tag" onClick={() => setMode('prices')}>
                    {t('adminPurchasing.receipts.correctPrices')}
                  </Button>
                )}
                {manage && canReturn && (
                  <Button variant="secondary" iconStart="back" onClick={() => setMode('return')}>
                    {t('adminPurchasing.returns.start')}
                  </Button>
                )}
              </div>
            ),
          }
        : {})}
    >
      {!receipt ? (
        <p className={styles.muted} aria-busy="true">
          {t('adminInventory.loading')}
        </p>
      ) : (
        <div className={styles.orderView}>
          <div className={styles.orderHead}>
            <div className={styles.orderHeadText}>
              <span className={styles.orderSupplierBig}>{receipt.supplier.name}</span>
              <span className={styles.muted}>
                {[
                  clock.dateTime(receipt.receivedAt),
                  receipt.receivedBy && t('adminInventory.by', { name: receipt.receivedBy }),
                  receipt.order && text.ref('order', receipt.order.number),
                  receipt.invoiceNumber &&
                    t('adminPurchasing.receipts.invoiceNo', { number: receipt.invoiceNumber }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
            {receipt.proofKey && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="camera"
                onClick={() => void viewPhoto(receipt.proofKey ?? '')}
              >
                {t('adminPurchasing.receipts.photo')}
              </Button>
            )}
          </div>

          {shown === 'prices' && (
            <PricesForm
              key={receipt.lines.map((l) => l.price).join()}
              receipt={receipt}
              alert={settings?.priceAlert}
              onDone={() => setMode('view')}
            />
          )}
          {shown === 'bill' && <BillForm receipt={receipt} onDone={() => setMode('view')} />}
          {shown === 'return' && <ReturnForm receipt={receipt} onDone={() => setMode('view')} />}

          {shown === 'view' && (
            <>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{t('adminPurchasing.orders.cols.item')}</th>
                    <th className={styles.num}>{t('adminPurchasing.orders.cols.came')}</th>
                    {receipt.total !== undefined && (
                      <th className={styles.num}>{t('adminPurchasing.receipts.priceCol')}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {receipt.lines.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <span className={styles.rowTitle}>{l.name}</span>
                        {l.rejected > 0 && (
                          <span className={cx(styles.rowMeta, styles.lateText)}>
                            {t('adminPurchasing.receipts.refused', {
                              quantity: text.packs(l.rejected, l.pack),
                              reason: l.rejectReason ?? '—',
                            })}
                          </span>
                        )}
                        {l.returned > 0 && (
                          <span className={styles.rowMeta}>
                            {t('adminPurchasing.receipts.returned', {
                              quantity: text.packs(l.returned, l.pack),
                            })}
                          </span>
                        )}
                        {l.accepted && (
                          <span className={styles.rowMeta}>
                            {t('adminPurchasing.receipts.accepted', {
                              expected: text.money(l.expectedPrice ?? 0),
                              name: l.accepted.by ?? '—',
                              date: clock.date(l.accepted.at),
                            })}
                          </span>
                        )}
                      </td>
                      <td className={styles.num}>{text.packs(l.quantity, l.pack)}</td>
                      {receipt.total !== undefined && (
                        <td className={styles.num}>
                          {l.price !== undefined ? text.perPack(l.price, l.pack) : '—'}
                          {l.flagged && (
                            <span className={styles.badge} data-tone="err">
                              {t('adminPurchasing.receipts.flagged', {
                                expected: text.money(l.expectedPrice ?? 0),
                              })}
                            </span>
                          )}
                          {l.flagged && manage && (
                            <AcceptPriceButton
                              receiptId={receipt.id}
                              lineId={l.id}
                              name={l.name}
                              price={l.price ?? 0}
                            />
                          )}
                          {l.pricePending && (
                            <span className={styles.badge} data-tone="warn">
                              {t('adminPurchasing.receipts.toConfirm')}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {receipt.total !== undefined && (
                <dl className={styles.sums}>
                  {(receipt.tax ?? 0) > 0 && (
                    <>
                      <div>
                        <dt>{t('adminPurchasing.orders.subtotal')}</dt>
                        <dd>{text.money(receipt.total)}</dd>
                      </div>
                      <div>
                        <dt>{t('adminPurchasing.orders.taxTotal')}</dt>
                        <dd>{text.money(receipt.tax ?? 0)}</dd>
                      </div>
                    </>
                  )}
                  <div className={styles.grand}>
                    <dt>{t('adminPurchasing.orders.grand')}</dt>
                    <dd>{text.money(receipt.total + (receipt.tax ?? 0))}</dd>
                  </div>
                  {receipt.billTotal !== undefined && (
                    <div>
                      <dt>{t('adminPurchasing.receipts.billTotal')}</dt>
                      <dd>{text.money(receipt.billTotal)}</dd>
                    </div>
                  )}
                  {tracked && receipt.dueOn && (
                    <div>
                      <dt>{t('adminPurchasing.receipts.dueOn')}</dt>
                      <dd>{clock.day(receipt.dueOn)}</dd>
                    </div>
                  )}
                </dl>
              )}
              {receipt.note && (
                <p className={styles.note}>
                  <Icon name="msg" size="xs" />
                  {receipt.note}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </Dialog>
  );
}
