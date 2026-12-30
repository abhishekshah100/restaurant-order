'use client';

import { useBranchSettings, useContent } from '@/api/hooks';
import type { Vars } from '@/api/translator';
import { Button, Icon } from '@/components/ui';
import { settingsHref } from '@/lib/adminSettings';
import { taxNameKey } from '@/lib/branchSettings';
import { PART_PARAM } from '@/lib/findSettings';
import { numberLocale } from '@/lib/money';
import { settingsToFix } from '@/lib/setupChecklist';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ToFix.module.css';

/**
 * What to put right first, above the sections of Settings: tax charged without its number, ways
 * to pay by scanning without a QR code. Each opens where it's done, and is gone once it is.
 */
export function ToFix() {
  const t = useContent('common');
  const { branch, region, can } = useAdminWorkspace();
  const data = useBranchSettings(can('branch.settings.manage') ? branch.id : undefined).data;
  if (!data) return null;
  const { taxId, paymentQrs } = settingsToFix(data.settings, data.choices);
  const names = new Intl.ListFormat(numberLocale(region), { type: 'disjunction' });
  const rows: { id: 'taxId' | 'paymentQrs'; href: string; words: Vars }[] = [];
  if (taxId) {
    rows.push({
      id: 'taxId',
      href: `${settingsHref('tax')}?${PART_PARAM}=tax-id`,
      words: { tax: t(`adminSettings.tax.taxNames.${taxNameKey(data.settings.tax)}`) },
    });
  }
  if (paymentQrs.length > 0) {
    rows.push({
      id: 'paymentQrs',
      href: settingsHref('paymentQrs'),
      words: { methods: names.format(paymentQrs.map((m) => t(`paymentMethods.${m}`))) },
    });
  }
  if (rows.length === 0) return null;

  return (
    <section className={styles.panel} aria-label={t('adminSettings.fix.label')}>
      <ul>
        {rows.map(({ id, href, words }) => {
          const title = t(`adminSettings.fix.${id}.title`, words);
          const action = t(`adminSettings.fix.${id}.action`);
          return (
            <li key={id} className={styles.row}>
              <Icon name="alert" size="md" className={styles.icon} />
              <div className={styles.text}>
                <p className={styles.title}>{title}</p>
                <p className={styles.body}>{t(`adminSettings.fix.${id}.body`, words)}</p>
              </div>
              <Button
                href={href}
                variant="secondary"
                size="sm"
                aria-label={`${action}: ${title}`}
                className={styles.action}
              >
                {action}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
