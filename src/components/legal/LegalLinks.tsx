'use client';

import Link from 'next/link';
import { useContent } from '@/api/hooks';
import { cx } from '@/lib/cx';
import styles from './LegalLinks.module.css';

/** "Privacy notice · Terms of use", small, at the foot of the guest's start, scan and help screens. */
export function LegalLinks({ className }: { className?: string }) {
  const t = useContent('common');
  return (
    <nav aria-label={t('legal.label')} className={cx(styles.links, className)}>
      <Link href="/privacy/">{t('legal.privacy')}</Link>
      <span aria-hidden="true">·</span>
      <Link href="/terms/">{t('legal.terms')}</Link>
    </nav>
  );
}
