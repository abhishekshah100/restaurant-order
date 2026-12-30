'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { useContent } from '@/api/hooks';
import { useCleanTable, useFreeTable } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { AdminTableDetail } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './FreeTableDialog.module.css';

/**
 * "Free Table 5?": the guests have left, so the table is available again and their visit ends
 * (POST …/tables/:table/free). Not while the table still owes money (the server answers 409
 * bill_open): then it says so and offers to collect the bill and free it after.
 */
export function FreeTableDialog({
  detail,
  onCollect,
  onClose,
}: {
  detail: Pick<AdminTableDetail, 'table' | 'due'>;
  /** Opens the table's collect dialog (this one closes); the table is freed once it's paid. */
  onCollect: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region, money, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const free = useFreeTable();
  const clean = useCleanTable();
  // Which button was tapped, for its spinner.
  const [cleanToo, setCleanToo] = useState(false);
  // Freed tables wait to be cleaned (Settings › Ways to order): one tap can do both (audit 3d).
  const cleaning = region.ordering.cleanTables !== false;
  const owing = detail.due > 0;
  const amount = money.format(detail.due);

  const freeTable = (alsoClean: boolean) =>
    free.mutate(
      { branchId: branch.id, table: detail.table },
      {
        onSuccess: async (freed) => {
          // Already cleared: clean too, so it's free for the next guests at once.
          if (alsoClean && freed.status === 'cleaning') {
            try {
              await clean.mutateAsync({ branchId: branch.id, table: detail.table });
              showToast(t('adminTables.detail.clean.done', { table: detail.table }), {
                tone: 'success',
              });
              onClose();
              return;
            } catch {
              // Freed, not cleaned: the message below says to mark it clean.
            }
          }
          // With the branch's Clean tables, it waits to be cleaned first.
          showToast(
            t(
              freed.status === 'cleaning'
                ? 'adminTables.detail.free.doneClean'
                : 'adminTables.detail.free.done',
              { table: detail.table },
            ),
            { tone: 'success' },
          );
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'bill_open')
              ? t('adminTables.detail.free.billOpen', {
                  table: detail.table,
                  amount: money.format(error.body?.due ?? detail.due),
                })
              : t('adminTables.detail.free.failed'),
            { tone: 'error' },
          ),
      },
    );

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={
        owing
          ? t('adminTables.detail.free.blockedTitle', { table: detail.table })
          : t('adminTables.detail.free.title', { table: detail.table })
      }
      footer={
        <div className={styles.actions}>
          <Button variant="secondary" className={owing ? styles.wide : undefined} onClick={onClose}>
            {owing ? t('adminTables.detail.free.close') : t('adminTables.detail.free.keep')}
          </Button>
          {owing ? (
            can('payments.collect') && (
              <Button iconStart="cash" className={styles.wide} onClick={onCollect}>
                {t('adminTables.detail.free.collectAndFree', { amount })}
              </Button>
            )
          ) : (
            <>
              <Button
                iconStart="check"
                loading={free.isPending && free.variables !== undefined && !cleanToo}
                disabled={free.isPending || clean.isPending}
                onClick={() => {
                  setCleanToo(false);
                  freeTable(false);
                }}
              >
                {t('adminTables.detail.free.confirm')}
              </Button>
              {cleaning && (
                <Button
                  variant="secondary"
                  className={styles.wide}
                  loading={cleanToo && (free.isPending || clean.isPending)}
                  disabled={free.isPending || clean.isPending}
                  onClick={() => {
                    setCleanToo(true);
                    freeTable(true);
                  }}
                >
                  {t('adminTables.detail.free.andClean')}
                </Button>
              )}
            </>
          )}
        </div>
      }
    >
      <div className={styles.body}>
        {owing ? (
          <p className={styles.unpaid}>{t('adminTables.detail.free.blocked', { amount })}</p>
        ) : (
          <p>{t('adminTables.detail.free.body')}</p>
        )}
      </div>
    </Dialog>
  );
}
