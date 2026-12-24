import { isApiError } from '@/api/client';
import type { Expense, ExpenseMethod } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import type { IconName } from '@/components/ui';
import { hasFeature } from '@/lib/adminPlan';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

const METHOD_ICON: Record<ExpenseMethod, IconName> = {
  drawer: 'cash',
  cash: 'cash',
  bank: 'store',
  card: 'card',
  wallet: 'mobile',
};
export const expenseIcon = (method: ExpenseMethod): IconName => METHOD_ICON[method];

/**
 * The words the Expenses page builds: amounts with their paisa, the ways paid, who and when, and
 * why one wasn't saved.
 */
export function useExpenseText() {
  const t = useContent('common');
  const { branch, money, clock } = useAdminWorkspace();
  /** The branch runs a cash drawer an expense can be paid from. */
  const drawer = hasFeature(branch, 'cashRegister');
  return {
    drawer,
    /** The package's History days (null: no limit): how far back expenses are seen and recorded. */
    planDays: branch.plan?.limits.reportDays ?? null,
    amount: money.formatExact,
    /** Beside a drawer, plain cash says it isn't the drawer's. */
    method: (method: ExpenseMethod): string =>
      method === 'cash' && drawer
        ? t('adminExpenses.methods.cashOther')
        : t(`adminExpenses.methods.${method}`),
    /** "17 Dec 2026, 7:42 PM by Asha". */
    who: (stamp: Expense['added']): string =>
      stamp.by
        ? t('adminExpenses.details.who', { time: clock.dateTime(stamp.at), name: stamp.by })
        : clock.dateTime(stamp.at),
    /** Why an expense wasn't saved. */
    failed: (error: unknown): string =>
      isApiError(error, 'register_closed')
        ? t('adminExpenses.errors.drawer')
        : isApiError(error, 'drawer_closed')
          ? t('adminExpenses.errors.drawerClosed')
          : isApiError(error, 'expense_cancelled')
            ? t('adminExpenses.errors.cancelled')
            : isApiError(error, 'entry_changed')
              ? t('adminExpenses.errors.recorded')
              : failedMessage(t, error, t('adminExpenses.errors.failed')),
  };
}
