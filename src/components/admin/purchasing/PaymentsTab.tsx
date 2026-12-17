'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, usePayables } from '@/api/hooks';
import { useStartSupplierPayments } from '@/api/mutations';
import { Button, Chip, Dialog, Icon, SearchField } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { cx } from '@/lib/cx';
import { isDayKey } from '@/lib/dayRange';
import { expenseMonths } from '@/lib/expenses';
import { bySupplierUrgency, firstPaymentsDay } from '@/lib/supplierPayments';
import type { SupplierBalance } from '@/types/purchasing';
import { DateInput } from '../DateInput';
import { useExpenseText } from '../expenses/useExpenseText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePaymentsExcel } from './usePaymentsExcel';
import forms from '../expenses/Expenses.module.css';
import styles from './Purchasing.module.css';
import own from './Payments.module.css';

const SupplierAccountDialog = dynamic(
  () => import('./SupplierAccountDialog').then((m) => m.SupplierAccountDialog),
  { ssr: false },
);

/** Searching helps from this many suppliers. */
const SEARCH_FROM = 6;

/** The day deliveries become bills to pay: picked to start, and moved until the first payment. */
function StartForm({
  today,
  from,
  onDone,
}: {
  today: string;
  /** Already started: the day it starts from. */
  from?: string;
  onDone?: () => void;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const { showToast } = useToast();
  const start = useStartSupplierPayments();
  const [day, setDay] = useState(from ?? today);
  const [tried, setTried] = useState(false);
  const first = firstPaymentsDay(today);
  const wrong = !isDayKey(day) || day > today || day < first;
  const submit = () => {
    setTried(true);
    if (wrong) return;
    start.mutate(
      { branchId: branch.id, from: day },
      {
        onSuccess: () => {
          showToast(t(`adminPurchasing.payments.start.${from ? 'moved' : 'done'}`), {
            tone: 'success',
          });
          onDone?.();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'payments_started')
              ? t('adminPurchasing.payments.errors.started')
              : failedMessage(t, error, t('adminPurchasing.payments.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };
  return (
    <div className={forms.form}>
      <div className={own.startForm}>
        <DateInput
          id="payments-from"
          label={t('adminPurchasing.payments.start.from')}
          required
          value={day}
          min={first}
          max={today}
          hint={from ? undefined : t('adminPurchasing.payments.start.fromHint')}
          error={
            tried && wrong
              ? t('adminPurchasing.payments.start.dayError', { first: clock.day(first) })
              : undefined
          }
          onChange={(event) => setDay(event.target.value)}
        />
      </div>
      <div>
        <Button iconStart="check" loading={start.isPending} onClick={submit}>
          {t(`adminPurchasing.payments.start.${from ? 'move' : 'action'}`)}
        </Button>
      </div>
    </div>
  );
}

/** A supplier: what's owed and what's late, bought and paid on the month picked; Pay. */
function SupplierCard({
  supplier: s,
  onOpen,
  onPay,
}: {
  supplier: SupplierBalance;
  onOpen: () => void;
  onPay: () => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = useExpenseText();
  const card = 'adminPurchasing.payments.card';
  return (
    <li>
      <article className={cx(styles.orderCard, s.overdue > 0 && styles.orderLate)}>
        <button
          type="button"
          className={styles.orderOpen}
          aria-label={t(`${card}.open`, { name: s.name })}
          onClick={onOpen}
        >
          <span className={styles.orderTop}>
            <span className={styles.orderSupplier}>{s.name}</span>
            {s.owed > 0 && <span className={own.cardAmount}>{text.amount(s.owed)}</span>}
          </span>
          <span className={styles.orderMeta}>
            {s.owed > 0
              ? [
                  s.openBills > 0 && t.plural(`${card}.bills`, s.openBills),
                  s.nextDue && s.overdue === 0 && t(`${card}.next`, { date: clock.day(s.nextDue) }),
                ]
                  .filter(Boolean)
                  .join(' · ')
              : s.credit > 0
                ? t(`${card}.ahead`, { amount: text.amount(s.credit) })
                : t(`${card}.nothing`)}
          </span>
          <span className={styles.badges}>
            {s.overdue > 0 && (
              <span className={styles.badge} data-tone="err">
                {t(`${card}.late`, { amount: text.amount(s.overdue) })}
              </span>
            )}
            {s.unconfirmed > 0 && (
              <span className={styles.badge} data-tone="warn">
                {t.plural(`${card}.unconfirmed`, s.unconfirmed)}
              </span>
            )}
            {s.removed && <span className={styles.badge}>{t(`${card}.removed`)}</span>}
          </span>
          <span className={styles.orderDue}>
            {t('adminPurchasing.payments.boughtPaid', {
              bought: text.amount(s.bought),
              paid: text.amount(s.paid),
            })}
          </span>
        </button>
        <div className={styles.orderFoot}>
          <Button size="sm" variant="secondary" iconStart="list" onClick={onOpen}>
            {t(`${card}.see`)}
          </Button>
          {s.owed > 0 && (
            <Button size="sm" iconStart="cash" onClick={onPay}>
              {t(`${card}.pay`)}
            </Button>
          )}
        </div>
      </article>
    </li>
  );
}

/**
 * Purchases › Payments (`purchase.pay`): until the branch tracks them, what it does and the day to
 * start from; then what's owed in all (late, due in a week, paid ahead), each supplier with the
 * late ones first, what was bought and paid this or last month, and Excel. A supplier opens its
 * bills and payments. `opened`: a supplier to open at once (Today › Bills to pay).
 */
export function PaymentsTab({ today, opened }: { today: string; opened?: string | undefined }) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const months = expenseMonths(today, clock.calendar);
  const [month, setMonth] = useState<'thisMonth' | 'lastMonth'>('thisMonth');
  const range = months[month] ?? months.thisMonth;
  const query = usePayables(branch.id, range);
  const excel = usePaymentsExcel();
  const [search, setSearch] = useState('');
  const [moving, setMoving] = useState(false);
  const [open, setOpen] = useState<{ id: string; paying?: boolean } | null>(
    opened ? { id: opened, paying: true } : null,
  );
  const data = query.data;

  if (!data) {
    return query.isError ? (
      <div className={styles.empty}>
        <p>{t('adminPurchasing.payments.failed')}</p>
        <Button variant="secondary" loading={query.isFetching} onClick={() => void query.refetch()}>
          {t('adminPurchasing.payments.retry')}
        </Button>
      </div>
    ) : (
      <p className={styles.muted} role="status">
        {t('adminPurchasing.payments.loading')}
      </p>
    );
  }

  if (!data.startedOn) {
    return (
      <section className={styles.setup} aria-labelledby="payments-start">
        <div className={styles.setupHead}>
          <h2 id="payments-start" className={styles.setupTitle}>
            {t('adminPurchasing.payments.start.title')}
          </h2>
          <p className={styles.muted}>{t('adminPurchasing.payments.start.intro')}</p>
        </div>
        <ul className={own.points}>
          {(['bills', 'before', 'stock'] as const).map((key) => (
            <li key={key}>{t(`adminPurchasing.payments.start.points.${key}`)}</li>
          ))}
        </ul>
        <StartForm today={today} />
      </section>
    );
  }

  const { total } = data;
  const q = search.trim().toLowerCase();
  const shown = bySupplierUrgency(data.suppliers).filter((s) => s.name.toLowerCase().includes(q));
  return (
    <div className={styles.today}>
      <dl className={own.totals} aria-label={t('adminPurchasing.payments.totals.label')}>
        {(['owed', 'overdue', 'dueSoon', 'credit'] as const)
          .filter((key) => key !== 'credit' || total.credit > 0)
          .map((key) => (
            <div
              key={key}
              className={own.total}
              data-tone={key === 'overdue' && total.overdue > 0 ? 'err' : undefined}
            >
              <dt>{t(`adminPurchasing.payments.totals.${key}`)}</dt>
              <dd>{text.amount(total[key])}</dd>
            </div>
          ))}
      </dl>
      <p className={own.since}>
        {t('adminPurchasing.payments.since', { date: clock.day(data.startedOn) })}
        {data.canMoveStart && (
          <button type="button" className={forms.link} onClick={() => setMoving(true)}>
            {t('adminPurchasing.payments.change')}
          </button>
        )}
      </p>
      <div className={styles.toolbar}>
        <div
          className={styles.views}
          role="group"
          aria-label={t('adminPurchasing.payments.period.label')}
        >
          {(['thisMonth', 'lastMonth'] as const).map((key) => (
            <Chip key={key} pressed={month === key} onClick={() => setMonth(key)}>
              {t(`adminPurchasing.payments.period.${key}`)}
            </Chip>
          ))}
        </div>
        <Button
          variant="secondary"
          size="sm"
          iconStart="list"
          loading={excel.busy}
          aria-label={t('adminPurchasing.payments.report.excelLabel')}
          onClick={() => void excel.download(range)}
        >
          {t(`adminPurchasing.payments.report.${excel.busy ? 'excelBusy' : 'excel'}`)}
        </Button>
      </div>
      {data.suppliers.length > SEARCH_FROM && (
        <SearchField
          value={search}
          onChange={setSearch}
          label={t('adminPurchasing.payments.search')}
          placeholder={t('adminPurchasing.payments.search')}
          className={styles.search}
        />
      )}
      {shown.length === 0 ? (
        <div className={styles.empty}>
          <Icon name="store" size="md" />
          <p>{t(`adminPurchasing.payments.${q ? 'noneFound' : 'none'}`)}</p>
        </div>
      ) : (
        <ul className={styles.orderCards}>
          {shown.map((s) => (
            <SupplierCard
              key={s.id}
              supplier={s}
              onOpen={() => setOpen({ id: s.id })}
              onPay={() => setOpen({ id: s.id, paying: true })}
            />
          ))}
        </ul>
      )}
      {open && (
        <SupplierAccountDialog
          key={open.id}
          supplierId={open.id}
          paying={open.paying}
          today={today}
          onClose={() => setOpen(null)}
        />
      )}
      {moving && (
        <Dialog
          open
          presentation="adaptive"
          title={t('adminPurchasing.payments.start.moveTitle')}
          description={t('adminPurchasing.payments.start.points.before')}
          onClose={() => setMoving(false)}
        >
          <StartForm today={today} from={data.startedOn} onDone={() => setMoving(false)} />
        </Dialog>
      )}
    </div>
  );
}
