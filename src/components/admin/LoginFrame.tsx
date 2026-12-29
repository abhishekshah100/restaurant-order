'use client';

import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import styles from './AdminLogin.module.css';

const ADMIN_BRAND = 'Restova';

/** The page around the staff sign-in and the locked screen: the brand beside (or above) a card. */
export function LoginFrame({
  compact,
  children,
}: {
  /** A lower band on phones: the keypad needs the height. */
  compact?: boolean;
  children: ReactNode;
}) {
  const t = useContent('common');
  return (
    <main className={styles.page}>
      <section className={cx(styles.panel, compact && styles.compact)}>
        <div className={styles.brand}>
          <Icon name="olive" size="lg" className={styles.brandMark} />
          <span className={styles.brandText}>
            <span className={styles.brandName}>{ADMIN_BRAND}</span>
            <span className={styles.descriptor}>{t('adminLogin.descriptor')}</span>
          </span>
        </div>
        <div className={styles.story}>
          <p className={styles.headline}>{t('adminLogin.panel.headline')}</p>
          <span className={styles.rule} aria-hidden="true" />
          <p className={styles.supporting}>{t('adminLogin.panel.body')}</p>
        </div>
      </section>

      <div className={styles.formPane}>
        <div className={styles.card}>{children}</div>
      </div>
    </main>
  );
}
