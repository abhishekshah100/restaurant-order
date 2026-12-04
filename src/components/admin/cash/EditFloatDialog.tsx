'use client';

import { useState } from 'react';
import type { CashSession } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useEditFloat } from '@/api/mutations';
import { Button, Dialog, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CashAmountField, useCashAmount } from './CashAmountField';
import styles from './CashRegister.module.css';

/**
 * The open drawer's opening balance corrected (typed wrong at opening): the right amount, typed
 * or counted in notes, and why (required). The drawer then shows what it was first.
 */
export function EditFloatDialog({
  session,
  onClose,
}: {
  session: CashSession;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const edit = useEditFloat();
  const cash = useCashAmount(String(session.float));
  const [note, setNote] = useState('');
  // Save was tried: what's missing says so.
  const [tried, setTried] = useState(false);
  const formatted = money.format(cash.amount ?? 0);

  const submit = () => {
    setTried(true);
    if (cash.amount === null || note.trim() === '') return;
    edit.mutate(
      {
        branchId: branch.id,
        body: {
          float: cash.amount,
          ...(cash.counted ? { count: cash.counted } : {}),
          note: note.trim(),
        },
      },
      {
        onSuccess: () => {
          showToast(t('adminCash.float.done', { amount: formatted }), { tone: 'success' });
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminCash.reverse.closed')
              : failedMessage(t, error, t('adminCash.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminCash.float.title')}
      description={t('adminCash.float.body', { amount: money.format(session.float) })}
      footer={
        <Button block iconStart="check" loading={edit.isPending} onClick={submit}>
          {t('adminCash.float.confirm', { amount: formatted })}
        </Button>
      }
    >
      <div className={styles.form}>
        <CashAmountField
          id="cash-float"
          label={t('adminCash.float.amount')}
          cash={cash}
          error={tried && cash.amount === null ? t('adminCash.errors.drawer') : undefined}
        />
        <Textarea
          id="cash-float-why"
          label={t('adminCash.float.why')}
          rows={2}
          maxLength={200}
          placeholder={t('adminCash.float.whyPlaceholder')}
          value={note}
          error={tried && note.trim() === '' ? t('adminCash.errors.why') : undefined}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
