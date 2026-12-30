'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Icon, Tabs } from '@/components/ui';
import { ADMIN_LINKS } from '@/lib/adminNav';
import {
  activeSettingsSection,
  canOpenPage,
  settingsFor,
  settingsPage,
  type SettingsSectionId,
} from '@/lib/adminSettings';
import type { PlanFeature } from '@/api/contracts/platform';
import { hasFeature } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { NoAccess } from '../shell/NoAccess';
import { usePlatformAdmin } from './usePlatformAdmin';
import styles from './SettingsFrame.module.css';
import { ShellBack } from '@/components/admin/shell/ShellBack';

/**
 * Every Settings page's frame: from 1024px an open page has the sections in a menu beside it; the
 * overview is that menu itself, so it goes without, and on phones the back arrow leads to it.
 * A section of several pages shows them as tabs above the page (each keeps its own address).
 */
export function SettingsFrame({ children }: { children: ReactNode }) {
  const t = useContent('common');
  const active = activeSettingsSection(usePathname());
  const { can, branch } = useAdminWorkspace();
  const platform = usePlatformAdmin();
  const has = (feature: PlanFeature) => hasFeature(branch, feature);
  const sections = settingsFor(can, platform, has);
  const page = active ? settingsPage(active) : undefined;
  const allowed = !page || canOpenPage(page, can, platform);
  // A page of a feature the package leaves out (hidden from the menu, opened by its link): back
  // to the Settings overview.
  const off = page?.feature !== undefined && !has(page.feature);
  const router = useRouter();
  useEffect(() => {
    if (off) router.replace(ADMIN_LINKS.settings);
  }, [off, router]);
  if (!active) return children;
  // The section this page is in, with the pages (tabs) this staff member may open.
  const section = sections.find((s) => s.pages.some((p) => p.id === active));

  return (
    <div className={styles.frame}>
      <nav className={styles.menu} aria-label={t('adminSettings.nav')}>
        <Link href={ADMIN_LINKS.settings} className={styles.menuTitle}>
          {t('adminSettings.title')}
        </Link>
        <ul className={styles.items}>
          {sections.map((item) => {
            const current = section?.id === item.id;
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className={cx(styles.item, current && styles.current)}
                  aria-current={current ? 'page' : undefined}
                >
                  <Icon name={item.icon} size="sm" />
                  {t(`adminSettings.topics.${item.id}.title`)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className={styles.content}>
        <ShellBack href={ADMIN_LINKS.settings} label={t('adminSettings.back')} />
        {allowed && section && section.pages.length > 1 && (
          <Tabs
            className={styles.tabs}
            label={t('adminSettings.tabs.label')}
            value={active}
            items={section.pages.map((p) => ({
              id: p.id,
              label: t(`adminSettings.tabs.${p.id as TabbedPage}`),
              href: p.href,
            }))}
          />
        )}
        {off ? null : !allowed ? <NoAccess /> : children}
      </div>
    </div>
  );
}

/** The pages that share their section with others: every one but Opening hours. */
type TabbedPage = Exclude<SettingsSectionId, 'hours'>;
