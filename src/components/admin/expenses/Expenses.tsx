'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import type { Expense, ExpenseMethod } from '@/api/contracts';
import { useContent, useExpenseCategories, useExpenses } from '@/api/hooks';
import { Button, Chip, EmptyState, Icon, Select } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { expensesPath } from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import {
  PAYMENT_HISTORY_LIMITS,
  groupByDay,
  parseDayRange,
  withPlanHistory,
  type DayRange,
} from '@/lib/dayRange';
import { expenseMethods, expenseMonths } from '@/lib/expenses';
import { monthToRepeat } from '@/lib/repeatExpenses';
import { DateRangeFilter } from '../DateRangeFilter';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { RepeatCard } from './RepeatCard';
import { useExpenseOutput } from './useExpenseOutput';
import { expenseIcon, useExpenseText } from './useExpenseText';
import history from '../payments/PaymentHistory.module.css';
import row from '../payments/LedgerRow.module.css';
import styles from './Expenses.module.css';

const ExpenseFormDialog = dynamic(
  () => import('./ExpenseFormDialog').then((m) => m.ExpenseFormDialog),
  { ssr: false },
);
const ExpenseDetailsDialog = dynamic(
  () => import('./ExpenseDetailsDialog').then((m) => m.ExpenseDetailsDialog),
  { ssr: false },
);
const CategoriesDialog = dynamic(
  () => import('./CategoriesDialog').then((m) => m.CategoriesDialog),
  { ssr: false },
);

/** How many a page of the list holds (a busy month in one). */
const PAGE = 200;

/** What was spent on one thing, as a share of the total; a tap shows only it (and back). */
function Breakdown({
  title,
  rows,
  total,
  chosen,
  onPick,
}: {
  title: string;
  rows: readonly { id: string; name: string; count: number; amount: number }[];
  total: number;
  chosen: string;
  onPick: (id: string) => void;
}) {
  const t = useContent('common');
  const text = useExpenseText();
  if (rows.length === 0) return null;
  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>{title}</h2>
      <ul className={styles.breakdown}>
        {rows.map((r) => {
          const percent = total > 0 ? Math.round((r.amount / total) * 100) : 0;
          return (
            <li key={r.id}>
              <button
                type="button"
                className={styles.share}
                aria-pressed={chosen === r.id}
                onClick={() => onPick(chosen === r.id ? '' : r.id)}
              >
                <span className={styles.shareHead}>
                  <span className={styles.shareName}>{r.name}</span>
                  <span className={styles.shareAmount}>{text.amount(r.amount)}</span>
                </span>
                <span className={styles.track} aria-hidden="true">
                  <span className={styles.fill} style={{ width: `${percent}%` }} />
                </span>
                <span className={styles.shareMeta}>
                  {t.plural('adminExpenses.count', r.count)} ·{' '}
                  {percent === 0 && r.amount > 0
                    ? t('adminExpenses.shareSmall')
                    : t('adminExpenses.share', { percent })}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One expense: what for and whom it paid, how, who added it; cancelled ones crossed out. */
function ExpenseRow({ expense: e, onOpen }: { expense: Expense; onOpen: () => void }) {
  const t = useContent('common');
  const text = useExpenseText();
  return (
    <li>
      <button
        type="button"
        className={cx(row.row, e.cancelled && styles.cancelledRow)}
        aria-label={[
          t('adminExpenses.list.open', {
            amount: text.amount(e.amount),
            category: e.category.name,
          }),
          e.cancelled && t('adminExpenses.list.cancelled'),
        ]
          .filter(Boolean)
          .join(' · ')}
        onClick={onOpen}
      >
        <span className={row.icon} aria-hidden="true">
          <Icon name={e.cancelled ? 'xc' : expenseIcon(e.method)} size="sm" />
        </span>
        <span className={row.body}>
          <span className={row.title}>
            <span className={row.method}>{e.category.name}</span>
            {e.paidTo && <span className={row.where}>{e.paidTo}</span>}
          </span>
          <span className={row.meta}>
            {[
              text.method(e.method),
              e.added.by && t('adminExpenses.list.by', { name: e.added.by }),
              e.billNumber && t('adminExpenses.list.bill', { number: e.billNumber }),
              e.photo && t('adminExpenses.list.photo'),
              e.edited && t('adminExpenses.list.edited'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {e.cancelled ? (
            <span className={row.reason}>
              {t('adminExpenses.list.cancelled')} · {e.cancelled.reason}
            </span>
          ) : (
            e.note && <span className={row.reason}>{e.note}</span>
          )}
        </span>
        <span className={row.end}>
          <span className={cx(row.amount, e.cancelled && styles.struck)}>
            {text.amount(e.amount)}
          </span>
        </span>
      </button>
    </li>
  );
}

/**
 * /admin/dashboard/expenses/: what the restaurant paid for (rent, electricity, salaries…), on this
 * month or the days picked: the total, by category and by how it was paid (a tap narrows
 * everything to it), then the expenses under their day, the latest first. Add an expense, or those
 * of the month before again (RepeatCard); open one to correct or cancel it; the categories; Excel
 * and Print. Backend only.
 */
export function Expenses() {
  const t = useContent('common');
  const router = useRouter();
  const backend = isBackendEnabled();
  const { branch, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const output = useExpenseOutput();
  const today = clock.dayKey(useNow(60_000) ?? new Date());
  const months = expenseMonths(today, clock.calendar, text.planDays);
  const limits = withPlanHistory(PAYMENT_HISTORY_LIMITS, text.planDays);
  const fromParam = useQueryParam('from');
  const toParam = useQueryParam('to');
  const days: DayRange =
    fromParam || toParam ? parseDayRange(fromParam, toParam, today, limits) : months.thisMonth;
  const repeat = monthToRepeat(days, {
    today,
    calendar: clock.calendar,
    planDays: text.planDays,
  });
  const [category, setCategory] = useState('');
  const [method, setMethod] = useState<ExpenseMethod | ''>('');
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  // The expense opened: its details, then the form to correct it.
  const [open, setOpen] = useState<Expense | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const filter = {
    ...days,
    ...(category ? { category } : {}),
    ...(method ? { method } : {}),
  };
  const query = useExpenses(branch.id, { ...filter, limit: PAGE }, backend);
  const categories = useExpenseCategories(branch.id, backend).data?.categories ?? [];
  const first = query.data?.pages[0];
  const expenses = query.data?.pages.flatMap((p) => p.expenses) ?? [];
  const filtered = category !== '' || method !== '';
  const clear = () => {
    setCategory('');
    setMethod('');
  };
  const goTo = (range: DayRange) => router.replace(expensesPath(range), { scroll: false });
  const period =
    days.from === days.to
      ? clock.day(days.from)
      : t('adminExpenses.range', { from: clock.day(days.from), to: clock.day(days.to) });
  const methods = expenseMethods(text.drawer);

  if (!backend) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>{t('adminExpenses.title')}</h1>
        <p className={styles.card}>{t('adminExpenses.backendOnly')}</p>
      </div>
    );
  }

  let content;
  if (first) {
    const byDay = groupByDay(expenses, (e) => e.day);
    content = (
      <>
        <section className={history.summary} aria-labelledby="expenses-total">
          <div className={styles.summaryHead}>
            <p className={history.period}>{period}</p>
            <div className={history.actions}>
              <Button
                variant="secondary"
                size="sm"
                iconStart="list"
                loading={output.busy}
                aria-label={t('adminExpenses.excelLabel')}
                onClick={() => void output.excel(filter)}
              >
                {output.busy ? t('adminExpenses.excelBusy') : t('adminExpenses.excel')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                iconStart="printer"
                onClick={() => output.print(first, expenses, query.hasNextPage, period)}
              >
                {t('adminExpenses.print')}
              </Button>
            </div>
          </div>
          <div className={history.net}>
            <h2 id="expenses-total" className={history.netLabel}>
              {t('adminExpenses.total')}
            </h2>
            <p className={history.netValue}>{text.amount(first.total.amount)}</p>
            <p className={history.netHint}>
              {[
                t.plural('adminExpenses.count', first.total.count),
                first.total.tax > 0 &&
                  t('adminExpenses.taxLine', { amount: text.amount(first.total.tax) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </section>

        <div className={styles.columns}>
          <aside className={styles.side}>
            <Breakdown
              title={t('adminExpenses.byCategory')}
              rows={first.byCategory}
              total={first.total.amount}
              chosen={category}
              onPick={setCategory}
            />
            <Breakdown
              title={t('adminExpenses.byMethod')}
              rows={first.byMethod.map((m) => ({
                ...m,
                id: m.method,
                name: text.method(m.method),
              }))}
              total={first.total.amount}
              chosen={method}
              onPick={(id) => setMethod(id as ExpenseMethod | '')}
            />
          </aside>
          <section className={styles.panel} aria-label={t('adminExpenses.list.title')}>
            <div className={styles.filters}>
              <Select
                id="expenses-category"
                label={t('adminExpenses.filter.category')}
                hideLabel
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">{t('adminExpenses.filter.allCategories')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select
                id="expenses-method"
                label={t('adminExpenses.filter.method')}
                hideLabel
                value={method}
                onChange={(event) => setMethod(event.target.value as ExpenseMethod | '')}
              >
                <option value="">{t('adminExpenses.filter.allMethods')}</option>
                {methods.map((m) => (
                  <option key={m} value={m}>
                    {text.method(m)}
                  </option>
                ))}
              </Select>
              {filtered && (
                <p className={cx(history.filterNote, styles.filterNote)}>
                  <span>{t('adminExpenses.filtered')}</span>
                  <button type="button" className={history.clear} onClick={clear}>
                    {t('adminExpenses.clear')}
                  </button>
                </p>
              )}
            </div>
            {expenses.length > 0 ? (
              <>
                {byDay.map(({ day, items }, index) => (
                  <section key={day} className={history.day} aria-label={clock.day(day)}>
                    <h3 className={history.dayHead}>
                      <span>{clock.day(day)}</span>
                      {/* The last day read may go on on the next page: no total for it yet. */}
                      {!(query.hasNextPage && index === byDay.length - 1) && (
                        <span className={history.dayTotal}>
                          {text.amount(
                            items.reduce((sum, e) => sum + (e.cancelled ? 0 : e.amount), 0),
                          )}
                        </span>
                      )}
                    </h3>
                    <ul className={styles.list}>
                      {items.map((e) => (
                        <ExpenseRow key={e.id} expense={e} onOpen={() => setOpen(e)} />
                      ))}
                    </ul>
                  </section>
                ))}
                {query.hasNextPage && (
                  <div className={history.more}>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={query.isFetchingNextPage}
                      onClick={() => void query.fetchNextPage()}
                    >
                      {t('adminExpenses.list.more')}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                icon={filtered ? 'search' : 'receipt'}
                tone="neutral"
                title={t(filtered ? 'adminExpenses.list.noneFiltered' : 'adminExpenses.list.none')}
                titleClassName="t-h3"
                className={styles.state}
                actions={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clear}>
                      {t('adminExpenses.clear')}
                    </Button>
                  ) : (
                    <Button size="sm" iconStart="plus" onClick={() => setAdding(true)}>
                      {t('adminExpenses.add')}
                    </Button>
                  )
                }
              >
                {t(
                  filtered ? 'adminExpenses.list.noneFilteredBody' : 'adminExpenses.list.noneBody',
                )}
              </EmptyState>
            )}
          </section>
        </div>
      </>
    );
  } else if (query.isError) {
    content = (
      <div className={styles.card}>
        <p>{t('adminExpenses.failed')}</p>
        <Button variant="secondary" loading={query.isFetching} onClick={() => void query.refetch()}>
          {t('adminExpenses.retry')}
        </Button>
      </div>
    );
  } else {
    content = (
      <p className={styles.hint} role="status">
        {t('adminExpenses.loading')}
      </p>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headText}>
          <h1 className={styles.title}>{t('adminExpenses.title')}</h1>
          <p className={styles.subtitle}>{t('adminExpenses.subtitle')}</p>
        </div>
        <div className={styles.headActions}>
          <Button variant="secondary" iconStart="tag" onClick={() => setManaging(true)}>
            {t('adminExpenses.categories')}
          </Button>
          <Button iconStart="plus" onClick={() => setAdding(true)}>
            {t('adminExpenses.add')}
          </Button>
        </div>
      </header>
      <section
        className={cx(history.days, styles.days)}
        aria-label={t('adminExpenses.details.day')}
      >
        <div className={styles.months} role="group" aria-label={t('adminExpenses.period.label')}>
          {(['thisMonth', 'lastMonth'] as const).map((key) => {
            const month = months[key];
            if (!month) return null;
            return (
              <Chip
                key={key}
                pressed={days.from === month.from && days.to === month.to}
                onClick={() => goTo(month)}
              >
                {t(`adminExpenses.period.${key}`)}
              </Chip>
            );
          })}
        </div>
        <DateRangeFilter
          id="expenses-days"
          range={days}
          today={today}
          limits={PAYMENT_HISTORY_LIMITS}
          fiscalYears
          planHistory
          onChange={goTo}
        />
      </section>
      {repeat && <RepeatCard key={days.from} days={days} before={repeat} today={today} />}
      {content}
      {adding && <ExpenseFormDialog today={today} onClose={() => setAdding(false)} />}
      {editing && (
        <ExpenseFormDialog today={today} editing={editing} onClose={() => setEditing(null)} />
      )}
      {open && (
        <ExpenseDetailsDialog
          expense={open}
          onEdit={() => {
            setEditing(open);
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {managing && <CategoriesDialog onClose={() => setManaging(false)} />}
      {output.sheet}
    </div>
  );
}
