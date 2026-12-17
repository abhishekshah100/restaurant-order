'use client';

import { useState } from 'react';
import { useContent, useSupplierAccount } from '@/api/hooks';
import { Button, Dialog, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { AccountEntry, SupplierAccount, SupplierBill } from '@/types/purchasing';
import { expenseIcon, useExpenseText } from '../expenses/useExpenseText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CancelPaymentDialog, OpeningDialog, ReturnCreditDialog } from './AccountForms';
import { PaySupplierDialog } from './PaySupplierDialog';
import { ReceiptDialog } from './ReceiptDialog';
import forms from '../expenses/Expenses.module.css';
import styles from './Purchasing.module.css';
import own from './Payments.module.css';

type Entry<K extends AccountEntry['kind']> = Extract<AccountEntry, { kind: K }>;

/** What's open in place of the account; closing it comes back to the account. */
type Step =
  | { at: 'account' | 'pay' | 'opening' }
  | { at: 'bill'; id: string }
  | { at: 'cancel'; payment: Entry<'payment'> }
  | { at: 'credit'; entry: Entry<'return'> };

const at = 'adminPurchasing.payments.account';

/** A delivery's bill: its day to pay and what's left of it; opens the delivery. */
function BillRow({ bill: b, onOpen }: { bill: SupplierBill; onOpen: () => void }) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = useExpenseText();
  return (
    <li>
      <button type="button" className={styles.delivery} onClick={onOpen}>
        <span className={styles.rowMain}>
          <span className={styles.rowTitle}>{t(`${at}.bill`, { n: b.number })}</span>
          <span className={cx(styles.rowMeta, b.overdue && styles.lateText)}>
            {[
              clock.date(b.receivedAt),
              b.invoiceNumber && t(`${at}.billNumber`, { number: b.invoiceNumber }),
              b.dueOn
                ? t(`${at}.${b.overdue ? 'wasDue' : 'payBy'}`, { date: clock.day(b.dueOn) })
                : t(`${at}.noDay`),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {b.unconfirmed && (
            <span className={styles.badge} data-tone="warn">
              {t(`${at}.unconfirmed`)}
            </span>
          )}
        </span>
        <span className={own.entryAmount}>
          {text.amount(b.due)}
          {b.due !== b.amount && (
            <small>{t(`${at}.ofTotal`, { amount: text.amount(b.amount) })}</small>
          )}
        </span>
      </button>
    </li>
  );
}

/** One line of everything so far: a delivery, goods sent back, or a payment (crossed out if cancelled). */
function HistoryRow({ entry: e, onStep }: { entry: AccountEntry; onStep: (step: Step) => void }) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = useExpenseText();
  let icon: React.ComponentProps<typeof Icon>['name'];
  let title: string;
  let meta: (string | false | undefined)[];
  let action: React.ReactNode = null;
  if (e.kind === 'bill') {
    icon = 'bag';
    title = t(`${at}.bill`, { n: e.number });
    meta = [
      clock.date(e.receivedAt),
      e.invoiceNumber && t(`${at}.billNumber`, { number: e.invoiceNumber }),
    ];
    action = (
      <button type="button" className={forms.link} onClick={() => onStep({ at: 'bill', id: e.id })}>
        {t('adminPurchasing.receipts.bill')}
      </button>
    );
  } else if (e.kind === 'return') {
    icon = 'back';
    title = t(`${at}.returned`, { n: e.receiptNumber });
    meta = [clock.date(e.at), t(`${at}.credit`), e.typed && t(`${at}.creditTyped`)];
    action = (
      <button
        type="button"
        className={forms.link}
        onClick={() => onStep({ at: 'credit', entry: e })}
      >
        {t(`${at}.creditEdit`)}
      </button>
    );
  } else {
    icon = e.cancelled ? 'xc' : expenseIcon(e.method);
    title = t(`${at}.payment`, { method: text.method(e.method) });
    meta = [
      clock.day(e.day),
      e.bills.length > 0 &&
        t(`${at}.forBills`, { numbers: e.bills.map((b) => `#${b.number}`).join(', ') }),
      e.reference && t(`${at}.reference`, { number: e.reference }),
      e.added.by && t(`${at}.by`, { name: e.added.by }),
      e.note,
    ];
    if (!e.cancelled) {
      action = (
        <button
          type="button"
          className={forms.link}
          onClick={() => onStep({ at: 'cancel', payment: e })}
        >
          {t(`${at}.cancel`)}
        </button>
      );
    }
  }
  const struck = e.kind === 'payment' && e.cancelled !== undefined;
  return (
    <li className={styles.row}>
      <span className={styles.pickIcon} aria-hidden="true">
        <Icon name={icon} size="sm" />
      </span>
      <span className={styles.rowMain}>
        <span className={styles.rowTitle}>{title}</span>
        <span className={styles.rowMeta}>{meta.filter(Boolean).join(' · ')}</span>
        {e.kind === 'payment' && e.cancelled && (
          <span className={styles.rowMeta}>
            {t(`${at}.cancelled`, { reason: e.cancelled.reason })}
          </span>
        )}
        {action}
      </span>
      <span className={cx(own.entryAmount, struck && own.struck)}>
        {e.kind === 'bill'
          ? text.amount(e.amount)
          : `−${text.amount(e.kind === 'return' ? e.credit : e.amount)}`}
      </span>
    </li>
  );
}

/**
 * One supplier: what's to pay (and late, or paid ahead), what was owed from before, the bills
 * still open, then everything so far. From here they're paid, a bill is put right (its delivery
 * opens), a payment cancelled, and a return's credit corrected.
 */
export function SupplierAccountDialog({
  supplierId,
  paying = false,
  today,
  onClose,
}: {
  supplierId: string;
  /** Opens on the payment form. */
  paying?: boolean | undefined;
  today: string;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const query = useSupplierAccount(branch.id, supplierId);
  const [step, setStep] = useState<Step>({ at: paying ? 'pay' : 'account' });
  const back = () => setStep({ at: 'account' });
  // The latest page has where things stand; older ones only add to what happened.
  const account: SupplierAccount | undefined = query.data?.pages[0];

  if (account) {
    if (step.at === 'pay') {
      return <PaySupplierDialog account={account} today={today} onClose={back} />;
    }
    if (step.at === 'opening') return <OpeningDialog account={account} onClose={back} />;
    if (step.at === 'cancel') {
      return <CancelPaymentDialog payment={step.payment} onClose={back} />;
    }
    if (step.at === 'credit') return <ReturnCreditDialog entry={step.entry} onClose={back} />;
    if (step.at === 'bill') return <ReceiptDialog id={step.id} onClose={back} />;
  }

  const started = account ? clock.day(account.startedOn) : '';
  const history = query.data?.pages.flatMap((p) => p.history) ?? [];
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      className={styles.orderDialog}
      title={account?.supplier.name ?? t('adminPurchasing.payments.loading')}
      footer={
        account && (
          <Button block iconStart="cash" onClick={() => setStep({ at: 'pay' })}>
            {t(`${at}.${account.owed > 0 ? 'pay' : 'payAhead'}`)}
          </Button>
        )
      }
    >
      {!account ? (
        query.isError ? (
          <div className={styles.empty}>
            <p>{t('adminPurchasing.payments.failed')}</p>
            <Button
              variant="secondary"
              loading={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {t('adminPurchasing.payments.retry')}
            </Button>
          </div>
        ) : (
          <p className={styles.muted} role="status">
            {t('adminPurchasing.payments.loading')}
          </p>
        )
      ) : (
        <div className={styles.orderView}>
          <div>
            <p className={styles.muted}>{t(`${at}.${account.owed > 0 ? 'owed' : 'settled'}`)}</p>
            {account.owed > 0 && <p className={own.owed}>{text.amount(account.owed)}</p>}
            {account.overdue > 0 && (
              <p className={styles.error}>
                {t(`${at}.late`, { amount: text.amount(account.overdue) })}
              </p>
            )}
            {account.credit > 0 && (
              <p>{t(`${at}.ahead`, { amount: text.amount(account.credit) })}</p>
            )}
            {account.supplier.paymentTermsDays !== undefined && (
              <p className={styles.muted}>
                {t.plural(`${at}.terms`, account.supplier.paymentTermsDays)}
              </p>
            )}
          </div>

          <section className={styles.billBox}>
            <div className={styles.blockHead}>
              <span>
                {account.opening.amount > 0
                  ? t(`${at}.opening`, { date: started })
                  : t(`${at}.openingNone`, { date: started })}
              </span>
              {account.opening.amount > 0 && <strong>{text.amount(account.opening.amount)}</strong>}
            </div>
            {account.opening.amount > 0 && account.opening.due !== account.opening.amount && (
              <span className={styles.muted}>
                {account.opening.due === 0
                  ? t(`${at}.openingPaid`)
                  : t(`${at}.openingLeft`, { amount: text.amount(account.opening.due) })}
              </span>
            )}
            <button type="button" className={forms.link} onClick={() => setStep({ at: 'opening' })}>
              {t(`${at}.${account.opening.amount > 0 ? 'openingEdit' : 'openingAdd'}`)}
            </button>
          </section>

          <section className={styles.editorBlock} aria-labelledby="account-bills">
            <h3 id="account-bills" className={styles.blockTitle}>
              {t(`${at}.bills`)}
            </h3>
            {account.bills.length > 0 ? (
              <ul className={styles.deliveries}>
                {account.bills.map((b) => (
                  <BillRow key={b.id} bill={b} onOpen={() => setStep({ at: 'bill', id: b.id })} />
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>{t(`${at}.noBills`)}</p>
            )}
          </section>

          <section className={styles.editorBlock} aria-labelledby="account-history">
            <h3 id="account-history" className={styles.blockTitle}>
              {t(`${at}.history`)}
            </h3>
            {history.length > 0 ? (
              <ul className={styles.rows}>
                {history.map((e) => (
                  <HistoryRow key={e.id} entry={e} onStep={setStep} />
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>{t(`${at}.noHistory`)}</p>
            )}
            {query.hasNextPage && (
              <div>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={query.isFetchingNextPage}
                  onClick={() => void query.fetchNextPage()}
                >
                  {t(`${at}.more`)}
                </Button>
              </div>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
