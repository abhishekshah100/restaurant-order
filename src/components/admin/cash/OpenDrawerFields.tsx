'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useOpenRegister } from '@/api/mutations';
import { Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CashAmountField, useCashAmount } from './CashAmountField';

/**
 * Opening the drawer: the cash in it (an amount, notes counted on a tap, or the last count in one
 * tap) and Open. On the Cash page, and in place on a collect form when the drawer is closed
 * (audit Phase 3c), so the payment being taken isn't lost.
 */
export function OpenDrawerFields({ id, lastCounted }: { id: string; lastCounted?: number }) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const open = useOpenRegister();
  const cash = useCashAmount();
  // Open was tried with no amount: the box says so.
  const [tried, setTried] = useState(false);
  const submit = () => {
    setTried(true);
    if (cash.amount === null) return;
    open.mutate(
      {
        branchId: branch.id,
        body: { float: cash.amount, ...(cash.counted ? { count: cash.counted } : {}) },
      },
      {
        onSuccess: (session) =>
          showToast(t('adminCash.open.done', { amount: money.format(session.float) }), {
            tone: 'success',
          }),
        onError: (error) =>
          showToast(
            isApiError(error, 'register_open')
              ? t('adminCash.open.exists')
              : failedMessage(t, error, t('adminCash.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };
  return (
    <>
      <CashAmountField
        id={id}
        label={t('adminCash.open.float')}
        cash={cash}
        error={tried && cash.amount === null ? t('adminCash.errors.drawer') : undefined}
        suggestion={
          lastCounted !== undefined
            ? {
                label: t('adminCash.open.useLast', { amount: money.format(lastCounted) }),
                amount: lastCounted,
              }
            : undefined
        }
      />
      <Button block iconStart="check" loading={open.isPending} onClick={submit}>
        {cash.amount !== null
          ? t('adminCash.open.confirmAmount', { amount: money.format(cash.amount) })
          : t('adminCash.open.confirm')}
      </Button>
    </>
  );
}
