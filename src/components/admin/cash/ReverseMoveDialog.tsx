'use client';

import { useState } from 'react';
import type { CashMovement } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useReverseCashMove } from '@/api/mutations';
import { Button, Dialog, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './CashRegister.module.css';

/**
 * Undoing a wrong "Add cash" / "Take cash out" on the open drawer: what the entry was, and why
 * it's wrong (required). The entry stays in the list, struck through, and no longer counts.
 */
export function ReverseMoveDialog({
  movement: m,
  onClose,
}: {
  movement: CashMovement;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, money, clock } = useAdminWorkspace();
  const { showToast } = useToast();
  const reverse = useReverseCashMove();
  const [note, setNote] = useState('');
  // Undo was tried without a reason: the box says so.
  const [tried, setTried] = useState(false);
  const amount = money.format(m.amount);

  const submit = () => {
    setTried(true);
    if (note.trim() === '') return;
    reverse.mutate(
      { branchId: branch.id, id: m.id, note: note.trim() },
      {
        onSuccess: () => {
          showToast(t('adminCash.reverse.done', { amount }), { tone: 'success' });
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminCash.reverse.closed')
              : isApiError(error, 'already_reversed')
                ? t('adminCash.reverse.already')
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
      title={t('adminCash.reverse.title')}
      description={t('adminCash.reverse.body')}
      footer={
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onClose}>
            {t('adminCash.reverse.cancel')}
          </Button>
          <Button iconStart="refresh" loading={reverse.isPending} onClick={submit}>
            {t('adminCash.reverse.confirm', { amount })}
          </Button>
        </div>
      }
    >
      <div className={styles.form}>
        <p className={styles.reverseWhat}>
          <strong>
            {t(m.kind === 'in' ? 'adminCash.reverse.wasIn' : 'adminCash.reverse.wasOut', {
              amount,
            })}
          </strong>
          <span className={styles.muted}>
            {[
              t(`adminCash.reasons.${m.reason}`),
              clock.time(m.at),
              m.by && t('adminCash.movements.by', { name: m.by }),
              m.note,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </p>
        <Textarea
          id="cash-reverse-why"
          label={t('adminCash.reverse.why')}
          rows={2}
          maxLength={200}
          placeholder={t('adminCash.reverse.whyPlaceholder')}
          value={note}
          error={tried && note.trim() === '' ? t('adminCash.errors.why') : undefined}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
