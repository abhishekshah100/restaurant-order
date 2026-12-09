'use client';

import { useContent } from '@/api/hooks';
import { useCleanTable } from '@/api/mutations';
import { Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * Mark clean: a freed table (`cleaning`, the branch's Clean tables) is cleaned and free again
 * (POST …/tables/:table/clean). For staff who free tables (`service.respond`); nothing else.
 */
export function CleanTableButton({ table, className }: { table: number; className?: string }) {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const clean = useCleanTable();
  if (!can('service.respond')) return null;
  return (
    <button
      type="button"
      className={className}
      aria-label={t('adminTables.detail.clean.label', { table })}
      disabled={clean.isPending}
      // Awaited, not mutate's callbacks: the button is gone once the table shows as free, and
      // the toast must still say so.
      onClick={async () => {
        try {
          await clean.mutateAsync({ branchId: branch.id, table });
          showToast(t('adminTables.detail.clean.done', { table }), { tone: 'success' });
        } catch {
          showToast(t('adminTables.detail.clean.failed'), { tone: 'error' });
        }
      }}
    >
      <Icon name="check" size="xs" />
      {t('adminTables.detail.clean.action')}
    </button>
  );
}
