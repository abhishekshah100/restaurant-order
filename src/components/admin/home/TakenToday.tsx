'use client';

import Link from 'next/link';
import { useContent, useTodayPayments } from '@/api/hooks';
import { Icon, Skeleton } from '@/components/ui';
import { paymentsPath, salesPath } from '@/lib/adminNav';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './HomePanels.module.css';

/**
 * Taken today: the branch's money so far, after refunds, and how much came online and in person.
 * The server's day summary, the same numbers as the strip on Payments (which it opens, beside
 * the Sales report for those who may read it). Only
 * one payment is read with it, so it stays light while it polls. `first`: it leads the page (an
 * owner's home), so its place is kept while it loads.
 */
export function TakenToday({ now, first }: { now: Date | null; first?: boolean }) {
  const t = useContent('common');
  const { branch, clock, can, isOff } = useAdminWorkspace();
  const { amount } = usePaymentText();
  const today = clock.dayKey(now ?? new Date());
  const money = useTodayPayments(branch.id, { from: today, to: today, limit: 1 });
  const day = money.data?.pages[0]?.summary;
  if (!day) {
    return first && money.isLoading ? <Skeleton shape="block" height={150} /> : null;
  }

  return (
    <section className={styles.panel} aria-labelledby="taken-title">
      <header className={styles.head}>
        <div>
          <h2 id="taken-title" className={styles.title}>
            {t(day.cashHidden ? 'adminPayments.noCash.taken' : 'adminPayments.strip.taken')}
          </h2>
          <p className={styles.subtitle}>
            {t(day.cashHidden ? 'adminPayments.noCash.hint' : 'adminPayments.strip.takenHint')}
          </p>
        </div>
        <div className={styles.links}>
          {can('reports.view') && !isOff('sales') && (
            <Link href={salesPath()} className={styles.all}>
              {t('adminHome.taken.sales')}
              <Icon name="chev" size="xs" />
            </Link>
          )}
          <Link href={paymentsPath('transactions')} className={styles.all}>
            {t('adminHome.taken.open')}
            <Icon name="chev" size="xs" />
          </Link>
        </div>
      </header>
      <dl className={styles.stats}>
        <div className={styles.stat}>
          <dt>{t('adminHome.taken.total')}</dt>
          <dd>{amount(day.net)}</dd>
        </div>
        <div className={styles.stat}>
          <dt>{t('adminPayments.strip.online')}</dt>
          <dd>{amount(day.online)}</dd>
        </div>
        <div className={styles.stat}>
          <dt>
            {t(day.cashHidden ? 'adminPayments.noCash.inPerson' : 'adminPayments.strip.inPerson')}
          </dt>
          <dd>{amount(day.inPerson)}</dd>
        </div>
      </dl>
    </section>
  );
}
