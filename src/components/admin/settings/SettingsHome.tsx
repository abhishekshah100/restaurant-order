'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { Icon, SearchField, type IconName } from '@/components/ui';
import { hasFeature } from '@/lib/adminPlan';
import { settingsFor } from '@/lib/adminSettings';
import { SEARCH_MAX, SEARCH_MIN, findPages } from '@/lib/staffSearch';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { ToFix } from './ToFix';
import { useFindableSettings } from './useFindableSettings';
import { usePlatformAdmin } from './usePlatformAdmin';
import { useSectionValues } from './useSectionValues';
import styles from './SettingsHome.module.css';

/**
 * /admin/dashboard/settings/: Find a setting, what to put right first, and the sections, a row
 * each with what it's set to now. While something is being looked for, what was found takes
 * their place; Enter opens the first.
 */
export function SettingsHome() {
  const t = useContent('common');
  const { branch, can } = useAdminWorkspace();
  const platform = usePlatformAdmin();
  const router = useRouter();
  const settings = useFindableSettings();
  const [typed, setTyped] = useState('');
  const query = typed.trim();
  const looking = query.length >= SEARCH_MIN;
  const found = findPages(settings, query, settings.length);
  const sections = settingsFor(can, platform, (f) => hasFeature(branch, f));
  const values = useSectionValues(sections);

  return (
    <div className={styles.home}>
      <header>
        <h1 className={styles.title}>{t('adminSettings.title')}</h1>
        <p className={styles.branch}>{branch.shortName}</p>
      </header>
      <SearchField
        id="find-setting"
        value={typed}
        onChange={(value) => setTyped(value.slice(0, SEARCH_MAX))}
        onSubmit={() => found[0] && router.push(found[0].href)}
        onEscape={() => setTyped('')}
        label={t('adminSettings.find.label')}
        placeholder={t('adminSettings.find.placeholder')}
        clearLabel={t('adminSettings.find.clear')}
      />
      {!looking && <ToFix />}
      <ul className={styles.rows}>
        {looking
          ? found.map((setting) => (
              <Row
                key={setting.href}
                href={setting.href}
                icon={setting.icon}
                title={setting.name}
                line={setting.part}
              />
            ))
          : sections.map((section) => (
              <Row
                key={section.id}
                href={section.href}
                icon={section.icon}
                title={t(`adminSettings.topics.${section.id}.title`)}
                line={values[section.id] || t(`adminSettings.topics.${section.id}.line`)}
              />
            ))}
      </ul>
      <p className={looking && found.length === 0 ? styles.none : 'visually-hidden'} role="status">
        {looking &&
          (found.length > 0
            ? t.plural('adminSettings.find.count', found.length)
            : t('adminSettings.find.none', { query }))}
      </p>
    </div>
  );
}

/** A section with what it's set to now, or a setting found with where it is. */
function Row({
  href,
  icon,
  title,
  line,
}: {
  href: string;
  icon: IconName;
  title: string;
  line: string;
}) {
  return (
    <li>
      <Link href={href} className={styles.row}>
        <span className={styles.icon} aria-hidden="true">
          <Icon name={icon} size="sm" />
        </span>
        <span className={styles.text}>
          <span className={styles.name}>{title}</span>
          <span className={styles.line}>{line}</span>
        </span>
        <Icon name="chev" size="sm" className={styles.arrow} />
      </Link>
    </li>
  );
}
