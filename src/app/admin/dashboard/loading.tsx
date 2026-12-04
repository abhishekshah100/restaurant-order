'use client';

import { useContent } from '@/api/hooks';
import { Skeleton } from '@/components/ui';
import styles from './loading.module.css';

/** Keeps the admin page area stable while a dashboard route loads. */
export default function Loading() {
  const t = useContent('common');

  return (
    <section className={styles.loading} aria-busy="true">
      <span className="visually-hidden" role="status">
        {t('adminShell.loading')}
      </span>
      <div className={styles.heading}>
        <Skeleton shape="title" className={styles.title} />
        <Skeleton className={styles.description} />
      </div>
      <div className={styles.stats}>
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} shape="block" className={styles.stat} />
        ))}
      </div>
      <div className={styles.panel}>
        <Skeleton shape="title" className={styles.panelTitle} />
        <div className={styles.filters}>
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} shape="block" className={styles.filter} />
          ))}
        </div>
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} shape="block" className={styles.row} />
        ))}
      </div>
    </section>
  );
}
