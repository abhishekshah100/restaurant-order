import { useContent } from '@/api/hooks';
import { Button, Icon, type IconName } from '@/components/ui';
import { ADMIN_NAV } from '@/lib/adminNav';
import { setupProgress, type SetupStep } from '@/lib/purchasingToday';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { TodayActions } from './TodayTab';
import styles from './Purchasing.module.css';

const INVENTORY_PATH =
  ADMIN_NAV.find((item) => item.id === 'inventory')?.href ?? '/admin/dashboard/';

const STEP_ICON: Record<SetupStep, IconName> = {
  ingredients: 'leaf',
  supplier: 'store',
  items: 'list',
  order: 'receipt',
};

/** Until buying is set up: its four steps, with the next one to do. */
export function BuyingSetup({
  setup,
  actions,
}: {
  setup: ReturnType<typeof setupProgress>;
  actions: Pick<TodayActions, 'onSuppliers' | 'onOpenOrder'>;
}) {
  const t = useContent('common');
  const { can } = useAdminWorkspace();
  const buys = can('purchase.manage');
  const stepAction = (step: SetupStep) => {
    switch (step) {
      case 'ingredients':
        return (
          <Button size="sm" iconEnd="arrow" href={INVENTORY_PATH}>
            {t('adminPurchasing.today.setup.ingredients.action')}
          </Button>
        );
      case 'supplier':
      case 'items':
        return (
          <Button size="sm" iconEnd="arrow" onClick={actions.onSuppliers}>
            {t(`adminPurchasing.today.setup.${step}.action`)}
          </Button>
        );
      case 'order':
        return buys ? (
          <Button size="sm" iconStart="plus" onClick={() => actions.onOpenOrder('new')}>
            {t('adminPurchasing.today.setup.order.action')}
          </Button>
        ) : null;
    }
  };

  return (
    <section className={styles.setup} aria-labelledby="po-setup">
      <div className={styles.setupHead}>
        <h2 id="po-setup" className={styles.setupTitle}>
          {t('adminPurchasing.today.setup.title')}
        </h2>
        <p className={styles.muted}>{t('adminPurchasing.today.setup.intro')}</p>
        <div
          className={styles.progress}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={setup.steps.length}
          aria-valuenow={setup.doneCount}
          aria-label={t('adminPurchasing.today.setup.progress', {
            done: setup.doneCount,
            total: setup.steps.length,
          })}
        >
          <span style={{ width: `${(setup.doneCount / setup.steps.length) * 100}%` }} />
        </div>
      </div>
      <ol className={styles.steps}>
        {setup.steps.map((step, index) => (
          <li
            key={step.id}
            className={styles.step}
            data-state={step.done ? 'done' : step.id === setup.next ? 'next' : 'later'}
          >
            <span className={styles.stepMark} aria-hidden="true">
              {step.done ? <Icon name="check" size="sm" /> : index + 1}
            </span>
            <span className={styles.stepText}>
              <span className={styles.stepTitle}>
                <Icon name={STEP_ICON[step.id]} size="xs" />
                {t(`adminPurchasing.today.setup.${step.id}.title`)}
              </span>
              <span className={styles.stepHint}>
                {t(`adminPurchasing.today.setup.${step.id}.hint`)}
              </span>
            </span>
            {step.id === setup.next && stepAction(step.id)}
          </li>
        ))}
      </ol>
    </section>
  );
}
