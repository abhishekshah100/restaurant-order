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
 * still works there. `sending`: on its way, until it's answered.
 */
const waiting = new Map<
  string,
  { timer: number; send: () => Promise<void>; sending?: Promise<void> }
>();

/** Sends a table's Free, once. */
const sendFree = (key: string) => {
  const free = waiting.get(key);
  if (!free) return undefined;
  window.clearTimeout(free.timer);
  free.sending ??= free.send().finally(() => waiting.delete(key));
  return free.sending;
};

/**
 * The next party is being seated at these tables: one just freed, its Undo time still running, is
 * freed first. Freed after, the server would take the new party for the one that left. Undefined
 * when none is waiting.
 */
export function freeFirst(
  branchId: string,
  tables: readonly number[],
): Promise<unknown> | undefined {
  const sent = tables.flatMap((table) => sendFree(`${branchId}:${table}`) ?? []);
  return sent.length > 0 ? Promise.all(sent) : undefined;
}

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
      waiting.set(key, {
        timer: window.setTimeout(() => void sendFree(key), FREE_UNDO_MS),
        send,
      });
      showToast(
        t(alsoClean ? 'adminTables.detail.free.freeingClean' : 'adminTables.detail.free.freeing', {
          table,
        }),
        {
          duration: FREE_UNDO_MS,
          actionLabel: t('adminTables.detail.free.undo'),
          onAction: () => {
            const freeing = waiting.get(key);
            if (!freeing || freeing.sending) return;
            window.clearTimeout(freeing.timer);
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
