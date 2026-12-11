'use client';

import Link from 'next/link';
import { useBranchMenu } from '@/api/adminDashboard';
import { useAdminStaff, useBranchSettings, useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { useDeviceJSON } from '@/hooks/useDeviceJSON';
import { isObject } from '@/lib/isObject';
import { ADMIN_LINKS, qrCodesPath, settingsPath } from '@/lib/adminNav';
import { cx } from '@/lib/cx';
import { setupPending, setupSteps, type SetupStepId } from '@/lib/setupChecklist';
import { STORAGE_KEYS } from '@/lib/storage';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import panels from './HomePanels.module.css';
import styles from './SetupChecklist.module.css';

/** Per branch, on this device: the list hidden, and the table QR codes printed. */
type Kept = Record<string, { hidden?: boolean; qrPrinted?: boolean }>;
const isKept = (v: unknown): v is Kept => isObject(v) && Object.values(v).every(isObject);
const NOTHING_KEPT: Kept = {};

const HREF: Record<SetupStepId, string> = {
  dishes: ADMIN_LINKS.menu,
  paymentQrs: settingsPath('payment-qr'),
  taxId: settingsPath('tax'),
  photo: settingsPath('branch'),
  staff: settingsPath('staff'),
  printQr: qrCodesPath(),
};

/**
 * Get ready for your first guests (audit Phase 3e): for owners and managers, what the branch
 * still needs, each line ticking itself from what the branch holds (lib/setupChecklist) and
 * opening the page where it's done. Gone once nothing the data can tell is missing, or hidden on
 * this device.
 */
export function SetupChecklist() {
  const t = useContent('common');
  const { branch, region, can } = useAdminWorkspace();
  const canStaff = can('staff.manage');
  const settings = useBranchSettings(branch.id).data;
  const { menu } = useBranchMenu(region);
  // Unreadable (the mock has no staff list): that step is left out.
  const staff = useAdminStaff(canStaff ? branch.id : undefined);
  const [kept, setKept] = useDeviceJSON(STORAGE_KEYS.setupChecklist, isKept, NOTHING_KEPT);
  const mine = kept[branch.id] ?? {};
  if (!settings || !menu || (canStaff && staff.isPending) || mine.hidden) return null;

  const steps = setupSteps({
    dishes: menu.dishes.length,
    settings: settings.settings,
    choices: settings.choices,
    staff: canStaff ? staff.data?.staff.length : undefined,
    canPrintQr: can('tables.manage'),
    qrPrinted: mine.qrPrinted === true,
  });
  if (!setupPending(steps)) return null;
  const done = steps.filter((s) => s.done).length;
  const keep = (change: Kept[string]) => setKept({ ...kept, [branch.id]: { ...mine, ...change } });

  return (
    <section className={panels.panel} aria-labelledby="setup-title">
      <header className={panels.head}>
        <div>
          <h2 id="setup-title" className={panels.title}>
            {t('adminHome.setup.title')}
          </h2>
          <p className={panels.subtitle}>
            {t('adminHome.setup.progress', { done, total: steps.length })}
          </p>
        </div>
        <button type="button" className={styles.hide} onClick={() => keep({ hidden: true })}>
          {t('adminHome.setup.hide')}
        </button>
      </header>
      <ol className={styles.steps}>
        {steps.map((step) => (
          <li key={step.id} className={cx(styles.step, step.done && styles.done)}>
            {step.done ? (
              <Icon name="checkc" size="sm" className={styles.mark} />
            ) : (
              <span className={styles.todo} aria-hidden="true" />
            )}
            <Link href={HREF[step.id]} className={styles.link}>
              <span className={styles.label}>{t(`adminHome.setup.steps.${step.id}.label`)}</span>
              <span className={styles.hint}>
                {step.done ? t('adminHome.setup.done') : t(`adminHome.setup.steps.${step.id}.hint`)}
              </span>
            </Link>
            {step.manual && !step.done && (
              <button
                type="button"
                className={styles.tick}
                aria-label={t('adminHome.setup.markDone', {
                  step: t(`adminHome.setup.steps.${step.id}.label`),
                })}
                onClick={() => keep({ qrPrinted: true })}
              >
                <Icon name="check" size="xs" />
                {t('adminHome.setup.tick')}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
