'use client';

import { useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useContent, useInventoryDashboard } from '@/api/hooks';
import { useMarkMade } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { NotMadeRound } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './Inventory.module.css';

/**
 * Orders the kitchen never started (never moved on the board, never served): they took no stock,
 * as a paid bill isn't proof food was made. All ticked; untick any that weren't made, then mark
 * the rest made in one tap. Cancelling one is done in Orders.
 */
export function NotMadeDialog({ onClose }: { onClose: () => void }) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const { showToast } = useToast();
  const list = useInventoryDashboard(branch.id, 'branch', true).data?.notMade;
  const mark = useMarkMade();
  const rounds = list?.rounds ?? [];
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const chosen = rounds.filter((r) => !skipped.has(r.roundId)).map((r) => r.roundId);

  const submit = () =>
    mark.mutate(
      { branchId: branch.id, rounds: chosen },
      {
        onSuccess: ({ made }) => {
          showToast(t.plural('adminInventory.notMade.done', made), { tone: 'success' });
          onClose();
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminInventory.errors.failed')), { tone: 'error' }),
      },
    );

  const who = (r: NotMadeRound) =>
    [
      r.table !== undefined
        ? t('adminInventory.notMade.table', { table: r.table })
        : r.token !== undefined
          ? t('adminInventory.notMade.token', { token: r.token })
          : null,
      r.code,
      r.round > 1 ? t('adminInventory.notMade.round', { round: r.round }) : null,
      clock.dateTime(r.placedAt),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminInventory.notMade.title')}
      description={t('adminInventory.notMade.body')}
      footer={
        rounds.length > 0 ? (
          <Button
            block
            iconStart="checkc"
            loading={mark.isPending}
            disabled={chosen.length === 0}
            onClick={submit}
          >
            {chosen.length === rounds.length
              ? t('adminInventory.notMade.markAll')
              : t.plural('adminInventory.notMade.markSome', chosen.length)}
          </Button>
        ) : undefined
      }
    >
      {rounds.length === 0 ? (
        <p className={styles.muted}>{t('adminInventory.notMade.empty')}</p>
      ) : (
        <>
          <ul className={styles.list}>
            {rounds.map((r) => (
              <li key={r.roundId}>
                <label className={styles.row}>
                  <span className={styles.rowMain}>
                    <span className={styles.rowName}>
                      {r.items
                        .map((i) => `${i.quantity}× ${i.size ? `${i.name} (${i.size})` : i.name}`)
                        .join(', ')}
                    </span>
                    <span className={styles.muted}>{who(r)}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={!skipped.has(r.roundId)}
                    onChange={(event) =>
                      setSkipped((all) => {
                        const next = new Set(all);
                        if (event.target.checked) next.delete(r.roundId);
                        else next.add(r.roundId);
                        return next;
                      })
                    }
                  />
                </label>
              </li>
            ))}
          </ul>
          {(list?.total ?? 0) > rounds.length && (
            <p className={styles.muted}>
              {t.plural('adminInventory.notMade.more', (list?.total ?? 0) - rounds.length)}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
