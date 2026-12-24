'use client';

import { useRef, useState } from 'react';
import type { Expense, ExpenseMethod } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { useAddExpenses } from '@/api/mutations';
import { Button, Dialog, Icon, Input, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { cx } from '@/lib/cx';
import type { DayRange } from '@/lib/dayRange';
import { expenseInput, expenseMethods, type ExpenseDraft } from '@/lib/expenses';
import { newEntryId, parseCost } from '@/lib/inventory';
import { sumMoney } from '@/lib/money';
import {
  monthWord,
  repeatDraft,
  repeatProblems,
  sameTaxShare,
  type RepeatOffer,
} from '@/lib/repeatExpenses';
import { DateInput } from '../DateInput';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useExpenseText } from './useExpenseText';
import fields from '../payments/PaymentFields.module.css';
import forms from './Expenses.module.css';
import styles from './Repeat.module.css';

/** One offered, as typed. */
interface Row {
  /** Its own: sent again, it's recorded once. */
  entryId: string;
  offer: RepeatOffer;
  draft: ExpenseDraft;
  /** Ticked: it was paid this month too. */
  on: boolean;
  /** The boxes for its day, way, tax and note are showing. */
  open: boolean;
  /** The tax was typed: it no longer follows the amount. */
  taxTyped: boolean;
  /** Why the server didn't take it. */
  refused?: string;
}

type Problems = ReturnType<typeof repeatProblems>;
/** The problems of boxes that only show once a row is opened. */
const inside = ({ day, tax }: Problems) => Boolean(day ?? tax);

/**
 * The month before's costs, to tick what was paid in the month shown too: the amount is filled in
 * and can be changed on the row; the day, the way, the tax and a note open under it (that month's
 * note only with a tap: it may name the month). Each is saved as if added on its own: those saved
 * leave the list, one that wasn't stays and says why, and saving again sends only what's left.
 */
export function RepeatDialog({
  offers,
  days,
  before,
  today,
  onClose,
}: {
  offers: readonly RepeatOffer[];
  days: DayRange;
  before: DayRange;
  today: string;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const { calendar } = clock;
  const text = useExpenseText();
  const { showToast } = useToast();
  const add = useAddExpenses();
  const list = useRef<HTMLFieldSetElement>(null);
  const [rows, setRows] = useState<Row[]>(() =>
    offers.map((offer) => ({
      entryId: newEntryId(),
      offer,
      draft: repeatDraft(offer.was, days, { today, calendar, drawer: text.drawer }),
      on: false,
      open: false,
      taxTyped: false,
    })),
  );
  const [often, setOften] = useState(false);
  // Save was tried: what's missing says so.
  const [tried, setTried] = useState(false);

  const month = monthWord(days.from, calendar);
  const monthBefore = monthWord(before.from, calendar);
  const monthly = rows.filter((r) => !r.offer.often);
  const oftenPaid = rows.filter((r) => r.offer.often);
  const shown = often ? rows : monthly;
  const allOn = shown.length > 0 && shown.every((r) => r.on);
  const picked = rows.filter((r) => r.on);
  const costOf = (some: readonly Row[]) =>
    sumMoney(some.map((r) => parseCost(r.draft.amount) ?? 0));
  const fromDrawer = costOf(picked.filter((r) => r.draft.method === 'drawer'));
  const problemsOf = (r: Row) => repeatProblems(r.draft, days, today, text.planDays);

  const change = (some: readonly Row[], to: Partial<Row>) =>
    setRows((all) =>
      all.map((r) => (some.some((s) => s.entryId === r.entryId) ? { ...r, ...to } : r)),
    );

  /** The first that matches in the list, once it's drawn. */
  const first = (what: string, then: (found: HTMLElement) => void) =>
    requestAnimationFrame(() => {
      const found = list.current?.querySelector<HTMLElement>(what);
      if (found) then(found);
    });

  const submit = () => {
    setTried(true);
    if (picked.length === 0) return;
    if (picked.some((r) => Object.keys(problemsOf(r)).length > 0)) {
      change(
        picked.filter((r) => inside(problemsOf(r))),
        { open: true },
      );
      first('[aria-invalid="true"]', (box) => box.focus());
      return;
    }
    const bodies = picked.flatMap((r) => {
      const body = expenseInput(r.draft, undefined);
      return body ? [{ entryId: r.entryId, ...body }] : [];
    });
    add.mutate(
      { branchId: branch.id, bodies },
      {
        onSuccess: (sent) => {
          const saved = new Set(sent.filter((s) => s.error === undefined).map((s) => s.entryId));
          if (saved.size === bodies.length) {
            const amount = text.amount(sumMoney(bodies.map((b) => b.amount)));
            showToast(t.plural('adminExpenses.repeat.added', saved.size, { amount }), {
              tone: 'success',
            });
            onClose();
            return;
          }
          const refused = new Map(
            sent
              .filter((s) => s.error !== undefined)
              .map((s) => [s.entryId, text.failed(s.error)] as const),
          );
          // One that wasn't saved opens: another way to pay may be what it needs.
          setRows((all) =>
            all
              .filter((r) => !saved.has(r.entryId))
              .map((r) => ({
                ...r,
                refused: refused.get(r.entryId),
                open: r.open || refused.has(r.entryId),
              })),
          );
          showToast(
            saved.size > 0
              ? t.plural('adminExpenses.repeat.some', saved.size, {
                  left: bodies.length - saved.size,
                })
              : ([...refused.values()][0] ?? t('adminExpenses.errors.failed')),
            { tone: 'error' },
          );
          first('[data-refused]', (row) => row.scrollIntoView({ block: 'nearest' }));
        },
        onError: (error) => showToast(text.failed(error), { tone: 'error' }),
      },
    );
  };

  const rowsOf = (some: readonly Row[]) => (
    <ul className={styles.list}>
      {some.map((row) => (
        <RepeatRow
          key={row.entryId}
          row={row}
          days={days}
          month={month}
          monthBefore={monthBefore}
          problems={tried && row.on ? problemsOf(row) : {}}
          onChange={(to) => change([row], to)}
        />
      ))}
    </ul>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminExpenses.repeat.heading', { month })}
      description={t('adminExpenses.repeat.body', { before: monthBefore })}
      footer={
        <div className={styles.foot}>
          {tried && picked.length === 0 ? (
            <p className={fields.error} role="alert">
              {t('adminExpenses.repeat.pick')}
            </p>
          ) : (
            fromDrawer > 0 && (
              <p className={forms.hint}>
                {t('adminExpenses.repeat.drawer', { amount: text.amount(fromDrawer) })}
              </p>
            )
          )}
          <Button
            block
            iconStart="plus"
            loading={add.isPending}
            meta={picked.length > 0 ? text.amount(costOf(picked)) : undefined}
            onClick={submit}
          >
            {picked.length > 0
              ? t.plural('adminExpenses.repeat.save', picked.length)
              : t('adminExpenses.repeat.saveEmpty')}
          </Button>
        </div>
      }
    >
      {/* Nothing changes while they're being saved. */}
      <fieldset ref={list} className={styles.rows} disabled={add.isPending}>
        <button type="button" className={forms.link} onClick={() => change(shown, { on: !allOn })}>
          <Icon name={allOn ? 'x' : 'check'} size="xs" />
          {t(`adminExpenses.repeat.${allOn ? 'none' : 'all'}`)}
        </button>
        {monthly.length > 0 && rowsOf(monthly)}
        {oftenPaid.length > 0 &&
          (often ? (
            <>
              <h3 className={forms.label}>
                {t('adminExpenses.repeat.oftenTitle', { before: monthBefore })}
              </h3>
              {rowsOf(oftenPaid)}
            </>
          ) : (
            <button type="button" className={forms.link} onClick={() => setOften(true)}>
              <Icon name="chevd" size="xs" />
              {t.plural('adminExpenses.repeat.often', oftenPaid.length, { before: monthBefore })}
            </button>
          ))}
      </fieldset>
    </Dialog>
  );
}

/** One cost of the month before: as it was, and once ticked, as it's paid now. */
function RepeatRow({
  row,
  days,
  month,
  monthBefore,
  problems,
  onChange,
}: {
  row: Row;
  days: DayRange;
  month: string;
  monthBefore: string;
  problems: Problems;
  onChange: (to: Partial<Row>) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = useExpenseText();
  const { draft, on, open, refused } = row;
  const { was, maybe } = row.offer;
  const id = `repeat-${row.entryId}`;
  const nameOf = (e: Expense) => [e.category.name, e.paidTo].filter(Boolean).join(', ');
  const name = nameOf(was);
  // Changed, so what the server said of it no longer stands.
  const set = (to: Partial<ExpenseDraft>, more: Partial<Row> = {}) =>
    onChange({ draft: { ...draft, ...to }, refused: undefined, ...more });
  const said = (key: keyof Problems) =>
    problems[key] && key !== 'day' ? t(`adminExpenses.errors.${problems[key]}`) : undefined;
  const wrong = said('amount');
  const amount = parseCost(draft.amount);
  const changed = amount !== null && amount !== was.amount;
  const tax = parseCost(draft.tax);

  return (
    <li className={cx(styles.row, on && styles.rowOn)} data-refused={refused ? '' : undefined}>
      <div className={styles.main}>
        <label className={styles.pick}>
          <input
            type="checkbox"
            checked={on}
            onChange={() => onChange({ on: !on, refused: undefined })}
          />
          <span className={styles.what}>
            <span className={forms.label}>{was.category.name}</span>
            {was.paidTo && <span className={forms.hint}>{was.paidTo}</span>}
            {!on && (
              <span className={styles.facts}>
                {[clock.day(was.day), text.method(was.method), was.note]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </span>
        </label>
        {on ? (
          <input
            id={`${id}-amount`}
            className={styles.amountBox}
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            aria-label={t('adminExpenses.repeat.amount', { name })}
            aria-invalid={wrong ? true : undefined}
            aria-describedby={wrong ? `${id}-wrong` : undefined}
            value={draft.amount}
            onChange={(event) => {
              const typed = event.target.value.replace(/[^\d.]/g, '');
              set({ amount: typed, ...(row.taxTyped ? {} : { tax: sameTaxShare(was, typed) }) });
            }}
          />
        ) : (
          <span className={styles.amount}>{text.amount(was.amount)}</span>
        )}
      </div>
      {maybe && (
        <p className={styles.maybe}>
          {t('adminExpenses.repeat.maybe', {
            month,
            amount: text.amount(maybe.amount),
            name: nameOf(maybe),
          })}
        </p>
      )}
      {on && (
        <div className={styles.now}>
          {wrong && (
            <p id={`${id}-wrong`} className={fields.error} role="alert">
              {wrong}
            </p>
          )}
          {refused && (
            <p className={fields.error} role="alert">
              {refused}
            </p>
          )}
          <div className={styles.nowLine}>
            <span className={styles.facts}>
              {[
                draft.day && clock.day(draft.day),
                draft.method && text.method(draft.method),
                tax && t('adminExpenses.repeat.tax', { amount: text.amount(tax) }),
                changed &&
                  t('adminExpenses.repeat.was', {
                    amount: text.amount(was.amount),
                    before: monthBefore,
                  }),
                draft.note.trim(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <button
              type="button"
              className={forms.link}
              aria-expanded={open}
              aria-label={t('adminExpenses.repeat.changeLabel', { name })}
              onClick={() => onChange({ open: !open })}
            >
              {t('adminExpenses.repeat.change')}
              <Icon name="chevd" size="xs" className={cx(open && styles.up)} />
            </button>
          </div>
          {was.note && !draft.note && (
            <button
              type="button"
              className={cx(forms.link, styles.noteAgain)}
              onClick={() => set({ note: was.note }, { open: true })}
            >
              <Icon name="plus" size="xs" />
              <span>{t('adminExpenses.repeat.note', { note: was.note })}</span>
            </button>
          )}
          {open && (
            <div className={forms.pair}>
              <DateInput
                id={`${id}-day`}
                label={t('adminExpenses.form.day')}
                required
                value={draft.day}
                min={days.from}
                max={days.to}
                error={
                  problems.day &&
                  t('adminExpenses.repeat.day', {
                    first: clock.day(days.from),
                    last: clock.day(days.to),
                  })
                }
                onChange={(event) => set({ day: event.target.value })}
              />
              <Select
                id={`${id}-method`}
                label={t('adminExpenses.form.method')}
                value={draft.method ?? ''}
                onChange={(event) => set({ method: event.target.value as ExpenseMethod })}
              >
                {expenseMethods(text.drawer).map((m) => (
                  <option key={m} value={m}>
                    {text.method(m)}
                  </option>
                ))}
              </Select>
              {was.tax !== undefined && (
                <Input
                  id={`${id}-tax`}
                  label={t('adminExpenses.form.tax')}
                  optional
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={10}
                  value={draft.tax}
                  hint={
                    changed && !row.taxTyped
                      ? t('adminExpenses.repeat.taxHint', { before: monthBefore })
                      : undefined
                  }
                  error={said('tax')}
                  onChange={(event) =>
                    set({ tax: event.target.value.replace(/[^\d.]/g, '') }, { taxTyped: true })
                  }
                />
              )}
              <Input
                id={`${id}-note`}
                label={t('adminExpenses.form.note')}
                optional
                maxLength={300}
                value={draft.note}
                onChange={(event) => set({ note: event.target.value })}
              />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
