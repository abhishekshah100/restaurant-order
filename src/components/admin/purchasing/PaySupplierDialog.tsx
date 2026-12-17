'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { usePaySupplier } from '@/api/mutations';
import { Button, Dialog, Input, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { expenseMethods } from '@/lib/expenses';
import { newEntryId, parseCost, quantityText } from '@/lib/inventory';
import {
  firstPaymentsDay,
  paymentDraft,
  paymentExtra,
  paymentInput,
  paymentProblems,
  ticked,
  type PaymentDraft,
} from '@/lib/supplierPayments';
import type { SupplierAccount } from '@/types/purchasing';
import { DateInput } from '../DateInput';
import { useExpenseText } from '../expenses/useExpenseText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import forms from '../expenses/Expenses.module.css';
import payments from '../payments/PaymentDialogs.module.css';
import fields from '../payments/PaymentFields.module.css';
import styles from './Purchasing.module.css';
import own from './Payments.module.css';

const at = 'adminPurchasing.payments.pay';
const errors = 'adminPurchasing.payments.errors';

/**
 * A supplier paid: the bills ticked (their sum fills the amount) or just an amount, which pays
 * the oldest first; how, the day, a cheque's number and a note. More than what it's for is only
 * saved once ticked as meant. Sent with an entry id, so a retry records it once.
 */
export function PaySupplierDialog({
  account,
  today,
  onClose,
}: {
  account: SupplierAccount;
  today: string;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock, region } = useAdminWorkspace();
  const text = useExpenseText();
  const { showToast } = useToast();
  const pay = usePaySupplier();
  const [entryId] = useState(newEntryId);
  const [draft, setDraft] = useState<PaymentDraft>(() => paymentDraft(today));
  const [tried, setTried] = useState(false);
  const set = (change: Partial<PaymentDraft>) => setDraft((d) => ({ ...d, ...change }));

  const problems = paymentProblems(draft, account, today);
  const limit = firstPaymentsDay(today);
  const first = account.startedOn > limit ? account.startedOn : limit;
  const said = (key: keyof typeof problems) => {
    const problem = tried ? problems[key] : undefined;
    return problem && t(`${errors}.${problem}`, { first: clock.day(first) });
  };
  const amount = parseCost(draft.amount);
  const extra = paymentExtra(account, draft);
  const bills = account.bills.filter((b) => b.due > 0);

  const submit = () => {
    setTried(true);
    if (Object.keys(problems).length > 0) return;
    const body = paymentInput(draft, account);
    if (!body) return;
    pay.mutate(
      { branchId: branch.id, id: account.supplier.id, body: { entryId, ...body } },
      {
        onSuccess: () => {
          showToast(
            t(`${at}.done`, { amount: text.amount(body.amount), name: account.supplier.name }),
            { tone: 'success' },
          );
          onClose();
        },
        onError: (error) => {
          const owed = isApiError(error, 'payment_exceeds') ? error.body?.owed : undefined;
          showToast(
            typeof owed === 'number'
              ? t(`${errors}.exceeds`, { amount: text.amount(owed) })
              : isApiError(error, 'register_closed')
                ? t(`${errors}.drawer`)
                : isApiError(error, 'entry_changed')
                  ? t(`${errors}.recorded`)
                  : failedMessage(t, error, t(`${errors}.failed`)),
            { tone: 'error' },
          );
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t(`${at}.title`, { name: account.supplier.name })}
      footer={
        <Button block iconStart="check" loading={pay.isPending} onClick={submit}>
          {amount ? t(`${at}.save`, { amount: text.amount(amount) }) : t(`${at}.saveEmpty`)}
        </Button>
      }
    >
      <div className={forms.form}>
        {account.owed > 0 && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t(`${at}.which`)}</legend>
            <p className={forms.hint}>{t(`${at}.whichHint`)}</p>
            <ul className={styles.items}>
              {account.opening.due > 0 && (
                <li className={styles.item}>
                  <label className={styles.pickRow}>
                    <input
                      type="checkbox"
                      checked={draft.opening}
                      onChange={() => setDraft((d) => ticked(account, d, 'opening'))}
                    />
                    <span className={styles.itemText}>
                      <span className={styles.itemName}>
                        {t(`${at}.before`, { date: clock.day(account.startedOn) })}
                      </span>
                    </span>
                    <strong>{text.amount(account.opening.due)}</strong>
                  </label>
                </li>
              )}
              {bills.map((b) => (
                <li key={b.id} className={styles.item}>
                  <label className={styles.pickRow}>
                    <input
                      type="checkbox"
                      checked={draft.bills.includes(b.id)}
                      onChange={() => setDraft((d) => ticked(account, d, b.id))}
                    />
                    <span className={styles.itemText}>
                      <span className={styles.itemName}>
                        {t('adminPurchasing.payments.account.bill', { n: b.number })}
                      </span>
                      <span className={b.overdue ? styles.lateText : styles.muted}>
                        {[
                          b.invoiceNumber &&
                            t('adminPurchasing.payments.account.billNumber', {
                              number: b.invoiceNumber,
                            }),
                          b.dueOn
                            ? t(
                                `adminPurchasing.payments.account.${b.overdue ? 'wasDue' : 'payBy'}`,
                                { date: clock.day(b.dueOn) },
                              )
                            : clock.date(b.receivedAt),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <strong>{text.amount(b.due)}</strong>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}
        <div>
          <Input
            id="payment-amount"
            label={`${t(`${at}.amount`)} (${region.currency.symbol})`}
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            value={draft.amount}
            error={said('amount')}
            onChange={(event) => set({ amount: event.target.value.replace(/[^\d.]/g, '') })}
          />
          {account.owed > 0 && draft.amount === '' && (
            <button
              type="button"
              className={forms.link}
              onClick={() => set({ amount: quantityText(account.owed) })}
            >
              {t(`${at}.all`, { amount: text.amount(account.owed) })}
            </button>
          )}
        </div>
        {extra > 0 && (
          <div className={own.extra}>
            <span>{t(`${at}.extra`, { amount: text.amount(extra) })}</span>
            <label className={own.tick}>
              <input
                type="checkbox"
                checked={draft.advance}
                onChange={(event) => set({ advance: event.target.checked })}
              />
              {t(`${at}.advance`)}
            </label>
            {said('advance') && (
              <p className={fields.error} role="alert">
                {said('advance')}
              </p>
            )}
          </div>
        )}
        <div role="radiogroup" aria-labelledby="payment-method" className={forms.methods}>
          <p id="payment-method" className={forms.label}>
            {t(`${at}.method`)}
          </p>
          <div className={payments.quick}>
            {expenseMethods(text.drawer).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={draft.method === m}
                className={payments.quickButton}
                onClick={() => set({ method: m })}
              >
                {text.method(m)}
              </button>
            ))}
          </div>
          {said('method') ? (
            <p className={fields.error} role="alert">
              {said('method')}
            </p>
          ) : (
            text.drawer &&
            (draft.method === 'drawer' || draft.method === 'cash') && (
              <p className={forms.hint}>
                {t(`${at}.${draft.method === 'drawer' ? 'drawerHint' : 'otherCashHint'}`)}
              </p>
            )
          )}
        </div>
        <div className={forms.pair}>
          <DateInput
            id="payment-day"
            label={t(`${at}.day`)}
            required
            value={draft.day}
            min={first}
            max={today}
            error={said('day')}
            onChange={(event) => set({ day: event.target.value })}
          />
          <Input
            id="payment-reference"
            label={t(`${at}.reference`)}
            optional
            maxLength={60}
            value={draft.reference}
            onChange={(event) => set({ reference: event.target.value })}
          />
        </div>
        <Textarea
          id="payment-note"
          label={t(`${at}.note`)}
          optional
          rows={2}
          maxLength={300}
          value={draft.note}
          onChange={(event) => set({ note: event.target.value })}
        />
      </div>
    </Dialog>
  );
}
