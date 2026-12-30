'use client';

import { useMemo } from 'react';
import { useContent } from '@/api/hooks';
import type { IconName } from '@/components/ui';
import { hasFeature } from '@/lib/adminPlan';
import { findableSettings } from '@/lib/findSettings';
import type { PageFound } from '@/lib/staffSearch';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePlatformAdmin } from './usePlatformAdmin';

export interface SettingFound extends PageFound {
  icon: IconName;
  /** Where it's kept: "Settings › Bills & payments", or the page it's on ("Reservations"). */
  part: string;
}

/**
 * Every setting this person may change here, by the names and words staff look for it with: Find
 * a setting, and the search box at the top.
 */
export function useFindableSettings(): SettingFound[] {
  const t = useContent('common');
  const { branch, can, isOff } = useAdminWorkspace();
  const platform = usePlatformAdmin();
  return useMemo(
    () =>
      findableSettings(can, isOff, platform, (f) => hasFeature(branch, f)).map((setting) => ({
        href: setting.href,
        icon: setting.icon,
        name: t(`adminSettings.find.items.${setting.id}.name`),
        about: t(`adminSettings.find.items.${setting.id}.words`),
        part:
          'topic' in setting
            ? t('adminSettings.find.where', {
                section: t(`adminSettings.topics.${setting.topic}.title`),
              })
            : t(`adminShell.nav.${setting.nav}`),
      })),
    [t, branch, can, isOff, platform],
  );
}
