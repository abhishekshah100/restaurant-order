'use client';

import { useContent } from '@/api/hooks';
import { LegalLinks } from '@/components/legal/LegalLinks';
import { EmptyState } from '@/components/ui';
import styles from './ScanPrompt.module.css';

/**
 * The start screen with no restaurant to show: no session, no link naming an outlet and no
 * earlier visit on this device. One site serves every restaurant, so it lists no one's outlets
 * and names no brand: it asks for the table's QR code (or the restaurant's ordering link).
 */
export function ScanPrompt() {
  const t = useContent('home');
  return (
    <main id="main" className={styles.page}>
      <div className={styles.body}>
        <EmptyState icon="qr" as="h1" title={t('start.scan.title')}>
          {t('start.scan.body')}
        </EmptyState>
        <LegalLinks />
      </div>
    </main>
  );
}
