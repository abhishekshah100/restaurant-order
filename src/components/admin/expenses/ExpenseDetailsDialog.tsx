'use client';

import { useState } from 'react';
import type { Expense } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useCancelExpense } from '@/api/mutations';
import { Button, Dialog, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { cx } from '@/lib/cx';
import { ProofThumbs } from '../payments/ProofThumbs';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useExpenseText } from './useExpenseText';
import styles from './Expenses.module.css';

/**
 * One expense in full: what it was for, the day, how and whom it paid, the bill and its photo,
 * who added and changed it. From here it's corrected, or cancelled with why (kept in the list,
 * crossed out); a cancelled one is only to read.
 */
export function ExpenseDetailsDialog({
  expense: e,
  onEdit,
  onClose,
}: {
  expense: Expense;
  onEdit: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const { showToast } = useToast();
  const cancel = useCancelExpense();
  const [cancelling, setCancelling] = useState(false);
  const [why, setWhy] = useState('');
  // Cancel was tried without a reason: the box says so.
  const [tried, setTried] = useState(false);
  const amount = text.amount(e.amount);

  const submit = () => {
    setTried(true);
    if (why.trim() === '') return;
    cancel.mutate(
      { branchId: branch.id, id: e.id, reason: why.trim() },
      {
        onSuccess: () => {
          showToast(t('adminExpenses.cancel.done', { amount }), { tone: 'success' });
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'expense_cancelled')
              ? t('adminExpenses.errors.cancelled')
              : failedMessage(t, error, t('adminExpenses.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };

  if (cancelling) {
    return (
      <Dialog
        open
        onClose={onClose}
        page="cancel"
        presentation="adaptive"
        title={t('adminExpenses.cancel.title')}
        description={t('adminExpenses.cancel.body')}
        footer={
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setCancelling(false)}>
              {t('adminExpenses.cancel.back')}
            </Button>
            <Button loading={cancel.isPending} onClick={submit}>
              {t('adminExpenses.cancel.confirm')}
            </Button>
          </div>
        }
      >
        <div className={styles.form}>
          <p>
            <strong>{amount}</strong> · {e.category.name} · {clock.day(e.day)}
          </p>
          {e.method === 'drawer' && (
            <p className={styles.hint}>
              {t(
                e.drawerClosed
                  ? 'adminExpenses.cancel.drawerClosed'
                  : 'adminExpenses.cancel.drawerOpen',
              )}
            </p>
          )}
          <Textarea
            id="expense-cancel-why"
            label={t('adminExpenses.cancel.why')}
            rows={2}
            maxLength={200}
            placeholder={t('adminExpenses.cancel.whyPlaceholder')}
            value={why}
            error={tried && why.trim() === '' ? t('adminExpenses.errors.why') : undefined}
            onChange={(event) => setWhy(event.target.value)}
          />
        </div>
      </Dialog>
    );
  }

  const facts: [string, string | undefined][] = [
    [t('adminExpenses.details.category'), e.category.name],
    [t('adminExpenses.details.day'), clock.day(e.day)],
    [t('adminExpenses.details.method'), text.method(e.method)],
    [t('adminExpenses.details.paidTo'), e.paidTo],
    [t('adminExpenses.details.bill'), e.billNumber],
    [t('adminExpenses.details.tax'), e.tax !== undefined ? text.amount(e.tax) : undefined],
    [t('adminExpenses.details.note'), e.note],
    [t('adminExpenses.details.added'), text.who(e.added)],
    [t('adminExpenses.details.edited'), e.edited && text.who(e.edited)],
    [
      t('adminExpenses.details.cancelled'),
      e.cancelled && `${text.who(e.cancelled)} · ${e.cancelled.reason}`,
    ],
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      page="details"
      presentation="adaptive"
      title={t('adminExpenses.details.title')}
      footer={
        e.cancelled ? undefined : (
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setCancelling(true)}>
              {t('adminExpenses.details.cancel')}
            </Button>
            <Button iconStart="pencil" onClick={onEdit}>
              {t('adminExpenses.details.edit')}
            </Button>
          </div>
        )
      }
    >
      <div className={styles.form}>
        <p className={cx(styles.big, e.cancelled && styles.struck)}>{amount}</p>
        <dl className={styles.facts}>
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
        {e.photo && (
          <div className={styles.methods}>
            <p className={styles.label}>{t('adminExpenses.details.photo')}</p>
            <ProofThumbs proofs={[e.photo]} source="expenses" />
          </div>
        )}
        {e.photoRemoved && <p className={styles.hint}>{t('adminExpenses.details.photoRemoved')}</p>}
      </div>
    </Dialog>
  );
}
