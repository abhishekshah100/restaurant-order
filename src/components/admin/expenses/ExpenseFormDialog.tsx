'use client';

import { useState } from 'react';
import type { Expense, ExpenseMethod } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useExpenseCategories } from '@/api/hooks';
import { useAddExpense, useEditExpense } from '@/api/mutations';
import { Button, Dialog, Icon, Input, Select, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { hasFeature } from '@/lib/adminPlan';
import {
  expenseDraft,
  expenseInput,
  expenseMethods,
  expenseProblems,
  firstExpenseDay,
  type ExpenseDraft,
} from '@/lib/expenses';
import { newEntryId, parseCost } from '@/lib/inventory';
import { DateInput } from '../DateInput';
import { ProofPicker } from '../payments/ProofPicker';
import { ProofThumbs } from '../payments/ProofThumbs';
import { useProofPhotos } from '../payments/useProofPhotos';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useExpenseText } from './useExpenseText';
import payments from '../payments/PaymentDialogs.module.css';
import fields from '../payments/PaymentFields.module.css';
import styles from './Expenses.module.css';

const PHOTO = 'bill';

/**
 * An expense added, or corrected (`editing`): how much, what for, how it was paid (from the cash
 * drawer, only while it's open), the day, who was paid and a photo of the bill; its number, the
 * tax on it and a note under "more". Once the drawer it was paid from closed, its amount and way
 * are shown but can't change. Sent with an entry id, so a retry records it once.
 */
export function ExpenseFormDialog({
  today,
  editing,
  onClose,
}: {
  today: string;
  editing?: Expense;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const { showToast } = useToast();
  const add = useAddExpense();
  const edit = useEditExpense();
  const photos = useProofPhotos(branch.id, 'expenses');
  const categories = useExpenseCategories(branch.id).data?.categories ?? [];
  const [entryId] = useState(newEntryId);
  const [draft, setDraft] = useState<ExpenseDraft>(() => expenseDraft(today, editing));
  // The photo the expense already has, until it's removed.
  const [kept, setKept] = useState(editing?.photo);
  const [moreOpen, setMoreOpen] = useState(
    Boolean(editing?.billNumber ?? editing?.tax ?? editing?.note),
  );
  // Save was tried: what's missing says so.
  const [tried, setTried] = useState(false);
  const set = (change: Partial<ExpenseDraft>) => setDraft((d) => ({ ...d, ...change }));

  const locked = editing?.drawerClosed === true;
  const firstDay = firstExpenseDay(today, text.planDays);
  const problems = expenseProblems(draft, today, editing, text.planDays);
  const uploading = photos.unsettled([PHOTO]);
  const said = (key: keyof typeof problems) => {
    const problem = tried ? problems[key] : undefined;
    return problem === undefined
      ? undefined
      : t(`adminExpenses.errors.${problem}`, { first: clock.day(firstDay) });
  };
  const amount = parseCost(draft.amount);
  const methods = expenseMethods(text.drawer);
  // One paid from a drawer the branch no longer runs keeps its way.
  if (editing && !methods.includes(editing.method)) methods.unshift(editing.method);
  const offered = categories.filter((c) => !c.hidden || c.id === editing?.category.id);

  const failed = (error: unknown) =>
    showToast(
      isApiError(error, 'register_closed')
        ? t('adminExpenses.errors.drawer')
        : isApiError(error, 'drawer_closed')
          ? t('adminExpenses.errors.drawerClosed')
          : isApiError(error, 'expense_cancelled')
            ? t('adminExpenses.errors.cancelled')
            : isApiError(error, 'entry_changed')
              ? t('adminExpenses.errors.recorded')
              : failedMessage(t, error, t('adminExpenses.errors.failed')),
      { tone: 'error' },
    );

  const submit = () => {
    setTried(true);
    // A box under "more" that needs looking at is shown.
    if (problems.tax) setMoreOpen(true);
    if (Object.keys(problems).length > 0 || uploading) return;
    const body = expenseInput(draft, photos.keysOf(PHOTO)[0] ?? kept);
    if (!body) return;
    const done = (message: string) => {
      showToast(message, { tone: 'success' });
      onClose();
    };
    if (editing) {
      edit.mutate(
        { branchId: branch.id, id: editing.id, body },
        { onSuccess: () => done(t('adminExpenses.form.saved')), onError: failed },
      );
    } else {
      add.mutate(
        { branchId: branch.id, body: { entryId, ...body } },
        {
          onSuccess: () =>
            done(t('adminExpenses.form.added', { amount: text.amount(body.amount) })),
          onError: failed,
        },
      );
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t(editing ? 'adminExpenses.form.editTitle' : 'adminExpenses.form.addTitle')}
      footer={
        <Button
          block
          iconStart={editing ? 'check' : 'plus'}
          loading={add.isPending || edit.isPending}
          onClick={submit}
        >
          {editing
            ? t('adminExpenses.form.saveEdit')
            : amount
              ? t('adminExpenses.form.save', { amount: text.amount(amount) })
              : t('adminExpenses.form.saveEmpty')}
        </Button>
      }
    >
      <div className={styles.form}>
        {locked && (
          <p className={styles.locked}>
            <Icon name="lock" size="xs" />
            {t('adminExpenses.form.locked')}
          </p>
        )}
        <Input
          id="expense-amount"
          label={`${t('adminExpenses.form.amount')} (${region.currency.symbol})`}
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          value={draft.amount}
          disabled={locked}
          error={said('amount')}
          onChange={(event) => set({ amount: event.target.value.replace(/[^\d.]/g, '') })}
        />
        <Select
          id="expense-category"
          label={t('adminExpenses.form.category')}
          value={draft.categoryId}
          hint={hasFeature(branch, 'inventory') ? t('adminExpenses.form.stockHint') : undefined}
          error={said('category')}
          onChange={(event) => set({ categoryId: event.target.value })}
        >
          <option value="">{t('adminExpenses.form.categoryPick')}</option>
          {offered.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <div role="radiogroup" aria-labelledby="expense-method" className={styles.methods}>
          <p id="expense-method" className={styles.label}>
            {t('adminExpenses.form.method')}
          </p>
          <div className={payments.quick}>
            {methods.map((m: ExpenseMethod) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={draft.method === m}
                className={payments.quickButton}
                disabled={locked}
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
            !locked &&
            text.drawer &&
            (draft.method === 'drawer' || draft.method === 'cash') && (
              <p className={styles.hint}>
                {t(
                  draft.method === 'drawer'
                    ? 'adminExpenses.form.drawerHint'
                    : 'adminExpenses.form.otherCashHint',
                )}
              </p>
            )
          )}
        </div>
        <div className={styles.pair}>
          <DateInput
            id="expense-day"
            label={t('adminExpenses.form.day')}
            required
            value={draft.day}
            min={firstDay}
            max={today}
            error={said('day')}
            onChange={(event) => set({ day: event.target.value })}
          />
          <Input
            id="expense-paid-to"
            label={t('adminExpenses.form.paidTo')}
            optional
            maxLength={80}
            placeholder={t('adminExpenses.form.paidToPlaceholder')}
            value={draft.paidTo}
            onChange={(event) => set({ paidTo: event.target.value })}
          />
        </div>
        {kept ? (
          <div className={styles.methods}>
            <p className={styles.label}>{t('adminExpenses.form.photoKept')}</p>
            <ProofThumbs proofs={[kept]} source="expenses" />
            <button type="button" className={styles.link} onClick={() => setKept(undefined)}>
              {t('adminExpenses.form.photoRemove')}
            </button>
          </div>
        ) : (
          <div className={styles.methods}>
            <ProofPicker
              id="expense-photo"
              label={t('adminExpenses.form.photo')}
              max={1}
              photos={photos.photosOf(PHOTO)}
              onAdd={(files) => photos.add(PHOTO, files.slice(0, 1))}
              onRemove={(id) => photos.remove(PHOTO, id)}
            />
            {tried && uploading ? (
              <p className={fields.error} role="alert">
                {t('adminExpenses.errors.photo')}
              </p>
            ) : (
              <p className={styles.hint}>{t('adminExpenses.form.photoHint')}</p>
            )}
          </div>
        )}
        {moreOpen ? (
          <>
            <div className={styles.pair}>
              <Input
                id="expense-bill"
                label={t('adminExpenses.form.billNumber')}
                optional
                maxLength={40}
                value={draft.billNumber}
                onChange={(event) => set({ billNumber: event.target.value })}
              />
              <Input
                id="expense-tax"
                label={t('adminExpenses.form.tax')}
                optional
                inputMode="decimal"
                autoComplete="off"
                maxLength={10}
                value={draft.tax}
                hint={t('adminExpenses.form.taxHint')}
                error={said('tax')}
                onChange={(event) => set({ tax: event.target.value.replace(/[^\d.]/g, '') })}
              />
            </div>
            <Textarea
              id="expense-note"
              label={t('adminExpenses.form.note')}
              optional
              rows={2}
              maxLength={300}
              value={draft.note}
              onChange={(event) => set({ note: event.target.value })}
            />
          </>
        ) : (
          <button type="button" className={styles.link} onClick={() => setMoreOpen(true)}>
            <Icon name="plus" size="xs" />
            {t('adminExpenses.form.more')}
          </button>
        )}
      </div>
    </Dialog>
  );
}
