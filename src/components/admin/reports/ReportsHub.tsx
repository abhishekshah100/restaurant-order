'use client';

import Link from 'next/link';
import { useContent } from '@/api/hooks';
import { EmptyState, Icon } from '@/components/ui';
import { reportsFor } from '@/lib/reports';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ReportsHub.module.css';

/**
 * Reports › All reports: every report this staff member may open, grouped by what it's about
 * (sales and money, kitchen, stock, staff, bookings), each with a line saying what it answers.
 * Only links (lib/reports): the reports stay where they are. Nothing is read from the server.
 */
export function ReportsHub() {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const groups = reportsFor(can, branch);

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t('adminReports.title')}</h1>
        <p className={styles.lead}>{t('adminReports.lead')}</p>
      </header>
      {groups.length === 0 && (
        <EmptyState icon="chart" tone="neutral" title={t('adminReports.empty')} />
      )}
      {groups.map(({ group, reports }) => (
        <section key={group} className={styles.group} aria-labelledby={`reports-${group}`}>
          <h2 id={`reports-${group}`} className={styles.groupTitle}>
            {t(`adminReports.groups.${group}`)}
          </h2>
          <ul className={styles.cards}>
            {reports.map((report) => (
              <li key={report.id}>
                <Link href={report.href} className={styles.card}>
                  <span className={styles.icon}>
                    <Icon name={report.icon} size="sm" />
                  </span>
                  <span className={styles.text}>
                    <span className={styles.name}>{t(`adminReports.items.${report.id}.name`)}</span>
                    <span className={styles.line}>{t(`adminReports.items.${report.id}.line`)}</span>
                  </span>
                  <Icon name="chev" size="xs" className={styles.go} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
