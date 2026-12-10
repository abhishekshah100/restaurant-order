'use client';

import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { settingsHref } from '@/lib/adminSettings';
import { planModes } from '@/lib/adminPlan';
import { servicesErrors } from '@/lib/branchSettings';
import type { OrderMode } from '@/types/branch';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsCard, SettingsEditor, ToggleRow } from '../shared/SettingsEditor';
import { OrderingLinks } from './OrderingLinks';
import styles from './ServicesEditor.module.css';

/** Where each service is set up in more detail (dine-in: the floor plan). */
const SETUP = {
  dineIn: settingsHref('floorPlan'),
  takeaway: settingsHref('pickup'),
  delivery: settingsHref('delivery'),
} satisfies Record<OrderMode, string>;

/**
 * Settings › Services: which ways guests can order at the branch — dine-in (table QR codes and
 * waiters' table orders), takeaway and delivery — at least one of them, and delivery only with
 * a zone to deliver to. Guests see only those that are on. Then whether guests can change or
 * cancel an order for the branch's few minutes after placing it (off by default: only staff),
 * and the takeaway and delivery links to share (OrderingLinks).
 */
export function ServicesEditor() {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const minutes = Math.max(1, Math.round(region.ordering.cancelWindowSeconds / 60));
  // Takeaway and delivery show only when the package has them.
  const modes = planModes(branch);

  return (
    <SettingsEditor
      section="services"
      title={t('adminSettings.sections.services.title')}
      subtitle={t('adminSettings.services.subtitle')}
      check={(value, data) => servicesErrors(value, data.settings.delivery.zones.length, modes)}
    >
      {({ value, saved, set }) => (
        <>
          <SettingsCard
            title={t('adminSettings.services.card')}
            hint={t('adminSettings.services.cardHint')}
          >
            <ul className={styles.services}>
              {modes.map((mode) => (
                <li key={mode} className={styles.service}>
                  <ToggleRow
                    id={`service-${mode}`}
                    label={t(`adminSettings.services.${mode}.label`)}
                    hint={
                      value[mode]
                        ? t(`adminSettings.services.${mode}.on`)
                        : t(`adminSettings.services.${mode}.off`)
                    }
                    checked={value[mode]}
                    onChange={(on) => set({ ...value, [mode]: on })}
                  />
                  <Button variant="ghost" size="sm" iconEnd="chev" href={SETUP[mode]}>
                    {t('adminSettings.services.configure', { mode: t(`modes.${mode}`) })}
                  </Button>
                </li>
              ))}
            </ul>
          </SettingsCard>
          {/* Links to share, for the services on as saved. */}
          <OrderingLinks
            modes={modes.filter((m): m is 'takeaway' | 'delivery' => m !== 'dineIn' && saved[m])}
          />
          <SettingsCard
            title={t('adminSettings.services.afterCard')}
            hint={t('adminSettings.services.afterCardHint')}
          >
            <ToggleRow
              id="service-guest-changes"
              label={t('adminSettings.services.guestChanges.label')}
              hint={
                value.guestChanges
                  ? t('adminSettings.services.guestChanges.on', {
                      minutes: t.plural('adminSettings.services.guestChanges.minutes', minutes),
                    })
                  : t('adminSettings.services.guestChanges.off')
              }
              checked={value.guestChanges}
              onChange={(on) => set({ ...value, guestChanges: on })}
            />
          </SettingsCard>
          {value.dineIn && (
            <SettingsCard
              title={t('adminSettings.services.tablesCard')}
              hint={t('adminSettings.services.tablesCardHint')}
            >
              <ToggleRow
                id="service-clean-tables"
                label={t('adminSettings.services.cleanTables.label')}
                hint={t(
                  value.cleanTables
                    ? 'adminSettings.services.cleanTables.on'
                    : 'adminSettings.services.cleanTables.off',
                )}
                checked={value.cleanTables}
                onChange={(on) => set({ ...value, cleanTables: on })}
              />
            </SettingsCard>
          )}
        </>
      )}
    </SettingsEditor>
  );
}
