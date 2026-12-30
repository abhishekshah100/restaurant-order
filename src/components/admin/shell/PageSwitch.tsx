import Link from 'next/link';
import { useContent } from '@/api/hooks';
import type { AdminNavId, AdminNavItem } from '@/lib/adminNav';
import styles from './PageSwitch.module.css';

/**
 * Two pages that go together, one tap apart at the top of either (Payments and Refunds &
 * cancellations, Stock and Purchases): the menu lists only the first (adminNav › pairFor).
 */
export function PageSwitch({ value, items }: { value: AdminNavId; items: AdminNavItem[] }) {
  const t = useContent('common');
  return (
    <nav className={styles.switch} aria-label={t('adminShell.nav.pair')}>
      {items.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          className={styles.page}
          aria-current={item.id === value ? 'page' : undefined}
        >
          {t(`adminShell.nav.${item.id}`)}
        </Link>
      ))}
    </nav>
  );
}
