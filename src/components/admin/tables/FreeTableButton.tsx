'use client';

import { useCallback } from 'react';
import { isApiError } from '@/api/client';
import { useContent } from '@/api/hooks';
import { useCleanTable, useFreeTable } from '@/api/mutations';
import { Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { FREE_UNDO_MS } from '@/lib/constants';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * Tables being freed, by branch and table: each is sent when its Undo time is up. Kept outside
 * any page, so moving to another page neither loses it nor sends it early; Undo on the toast
 * still works there.
 */
const waiting = new Map<string, number>();

/**
 * Free a paid table in one tap: "Freeing Table 5 · Undo" shows for 5 seconds, then the table is
 * freed (POST …/tables/:table/free) and, with `alsoClean`, marked clean too. Undo in that time
 * leaves it as it was, and nothing is sent. The server still refuses a table with an open bill
 * (409 bill_open), said in a toast. For a table that owes nothing; one that owes opens the
 * Free dialog (collect first).
 */
export function useFreeWithUndo() {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const free = useFreeTable();
  const clean = useCleanTable();
  const { mutateAsync: freeAsync } = free;
  const { mutateAsync: cleanAsync } = clean;

  return useCallback(
    (table: number, alsoClean = false) => {
      const key = `${branch.id}:${table}`;
      if (waiting.has(key)) return;
      const send = async () => {
        waiting.delete(key);
        try {
          const freed = await freeAsync({ branchId: branch.id, table });
          if (alsoClean && freed.status === 'cleaning') {
            try {
              await cleanAsync({ branchId: branch.id, table });
              showToast(t('adminTables.detail.clean.done', { table }), { tone: 'success' });
              return;
            } catch {
              // Freed, not cleaned: the message below says to mark it clean.
            }
          }
          showToast(
            t(
              freed.status === 'cleaning'
                ? 'adminTables.detail.free.doneClean'
                : 'adminTables.detail.free.done',
              { table },
            ),
            { tone: 'success' },
          );
        } catch (error) {
          showToast(
            isApiError(error, 'bill_open')
              ? t('adminTables.detail.free.billOpen', {
                  table,
                  amount: money.format(error.body?.due ?? 0),
                })
              : t('adminTables.detail.free.failed'),
            { tone: 'error' },
          );
        }
      };
      waiting.set(
        key,
        window.setTimeout(() => void send(), FREE_UNDO_MS),
      );
      showToast(
        t(alsoClean ? 'adminTables.detail.free.freeingClean' : 'adminTables.detail.free.freeing', {
          table,
        }),
        {
          duration: FREE_UNDO_MS,
          actionLabel: t('adminTables.detail.free.undo'),
          onAction: () => {
            const timer = waiting.get(key);
            if (timer === undefined) return;
            window.clearTimeout(timer);
            waiting.delete(key);
            showToast(t('adminTables.detail.free.undone', { table }));
          },
        },
      );
    },
    [branch.id, cleanAsync, freeAsync, money, showToast, t],
  );
}

/** Free table in one tap, with Undo (a paid table, guests gone). For staff who free tables. */
export function FreeTableButton({ table, className }: { table: number; className?: string }) {
  const t = useContent('common');
  const { can } = useAdminWorkspace();
  const freeTable = useFreeWithUndo();
  if (!can('service.respond')) return null;
  return (
    <button
      type="button"
      className={className}
      aria-label={t('adminHome.floor.freeLabel', { table })}
      onClick={() => freeTable(table)}
    >
      <Icon name="check" size="xs" />
      {t('adminTables.detail.free.action')}
    </button>
  );
}
