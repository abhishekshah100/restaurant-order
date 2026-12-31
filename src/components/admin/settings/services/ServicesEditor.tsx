'use client';

import { useContent } from '@/api/hooks';
import { planModes } from '@/lib/adminPlan';
import { servicesErrors } from '@/lib/branchSettings';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsEditor } from '../shared/SettingsEditor';
import { SettingsCard, ToggleRow } from '../shared/SettingsParts';
import { SettingsFold, SettingsFolds } from '../shared/SettingsFold';
import { OrderingLinks } from './OrderingLinks';
import styles from './ServicesEditor.module.css';

/**
 * Settings › Ways to order: which ways guests can order at the branch — dine-in (table QR codes
 * and waiters' table orders), takeaway and delivery — at least one of them, and delivery only
 * with a zone to deliver to. Guests see only those that are on. Then the takeaway and delivery
 * links to share (OrderingLinks) and, folded away, whether guests can change or cancel an order
 * for the branch's few minutes after placing it (off by default: only staff) and whether a freed
 * table waits to be cleaned.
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
          <SettingsCard>
            <ul className={styles.services}>
              {modes.map((mode) => (
                <li key={mode}>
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
                </li>
              ))}
            </ul>
          </SettingsCard>
          {/* Links to share, for the services on as saved. */}
          <OrderingLinks
            modes={modes.filter((m): m is 'takeaway' | 'delivery' => m !== 'dineIn' && saved[m])}
          />
          <SettingsFolds>
            <SettingsFold
              id="guest-changes"
              title={t('adminSettings.services.guestChanges.title')}
              value={
                value.guestChanges
                  ? t('adminSettings.services.guestChanges.now', {
                      minutes: t.plural('adminSettings.services.guestChanges.minutes', minutes),
                    })
                  : t('adminSettings.services.guestChanges.nowOff')
              }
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
            </SettingsFold>
            {value.dineIn && (
              <SettingsFold
                id="clean-tables"
                title={t('adminSettings.services.cleanTables.title')}
                value={t(
                  value.cleanTables
                    ? 'adminSettings.services.cleanTables.now'
                    : 'adminSettings.services.cleanTables.nowOff',
                )}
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
              </SettingsFold>
            )}
          </SettingsFolds>
        </>
      )}
    </SettingsEditor>
  );
}
