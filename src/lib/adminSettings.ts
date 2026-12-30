import type { IconName } from '@/components/ui/Icon/iconNames';
import type { PlanFeature } from '@/api/contracts/platform';
import type { StaffPermission } from '@/types/admin';
import { isBackendEnabled } from '@/api/backend';
import { settingsPath } from './adminNav';

/*
 * The Settings menu: eight sections named for the job ("Ways to order", "Staff & roles"), each
 * one page or a few pages shown as tabs. Every page keeps its own address (old links still open
 * it); the menu and the list show the sections, the tabs the pages. A new setting is a page under
 * app/admin/dashboard/settings/, an entry here (in its section), its words (common ›
 * adminSettings.topics / tabs / sections) and what staff may type to find it (lib/findSettings).
 */

/** A section of the menu. */
export type SettingsTopicId =
  'info' | 'hours' | 'tables' | 'ordering' | 'billing' | 'offers' | 'team' | 'branches';

/** A page (a tab of its section). */
export type SettingsSectionId =
  | 'details'
  | 'help'
  | 'legal'
  | 'hours'
  | 'floorPlan'
  | 'stations'
  | 'tax'
  | 'payments'
  | 'paymentQrs'
  | 'plan'
  | 'offers'
  | 'promoCodes'
  | 'services'
  | 'delivery'
  | 'pickup'
  | 'branches'
  | 'roles'
  | 'staff'
  | 'modules'
  | 'photos';

export interface SettingsSection {
  id: SettingsSectionId;
  href: string;
  /** Shown to staff holding this at the branch (the permission its server routes check). */
  needs: StaffPermission;
  /** Only for the platform (super admins): the restaurant's optional modules. */
  platformOnly?: true;
  /** Part of a feature the package can leave out: without it, the page is hidden (adminPlan). */
  feature?: PlanFeature;
  /** Needs the server (the mock keeps none of it): hidden without NEXT_PUBLIC_BACKEND_URL. */
  backendOnly?: true;
}

interface SettingsTopic {
  id: SettingsTopicId;
  icon: IconName;
  /** Its pages, in tab order; the first one staff may open is where the section opens. */
  pages: readonly SettingsSection[];
}

const MANAGE: StaffPermission = 'branch.settings.manage';

const SETTINGS_TOPICS: readonly SettingsTopic[] = [
  {
    id: 'info',
    icon: 'store',
    pages: [
      { id: 'details', href: settingsPath('branch'), needs: MANAGE },
      { id: 'help', href: settingsPath('help-page'), needs: MANAGE },
      // The restaurant's privacy notice and terms, for every branch: the owner's.
      { id: 'legal', href: settingsPath('legal'), needs: 'branches.manage', backendOnly: true },
    ],
  },
  {
    id: 'hours',
    icon: 'clock',
    pages: [{ id: 'hours', href: settingsPath('hours'), needs: MANAGE }],
  },
  {
    id: 'tables',
    icon: 'table',
    pages: [
      { id: 'floorPlan', href: settingsPath('floor-plan'), needs: 'tables.manage' },
      {
        id: 'stations',
        href: settingsPath('stations'),
        needs: MANAGE,
        feature: 'prepStations',
        backendOnly: true,
      },
    ],
  },
  {
    id: 'ordering',
    icon: 'cutlery',
    pages: [
      { id: 'services', href: settingsPath('services'), needs: MANAGE },
      { id: 'pickup', href: settingsPath('pickup'), needs: MANAGE, feature: 'takeaway' },
      { id: 'delivery', href: settingsPath('delivery'), needs: MANAGE, feature: 'delivery' },
    ],
  },
  {
    id: 'billing',
    icon: 'receipt',
    pages: [
      { id: 'payments', href: settingsPath('payments'), needs: MANAGE },
      { id: 'tax', href: settingsPath('tax'), needs: MANAGE },
      { id: 'paymentQrs', href: settingsPath('payment-qr'), needs: MANAGE },
      // How long proof photos are kept: the restaurant's, so the owner's.
      { id: 'photos', href: settingsPath('photos'), needs: 'branches.manage' },
    ],
  },
  {
    id: 'offers',
    icon: 'tag',
    pages: [
      { id: 'offers', href: settingsPath('offers'), needs: MANAGE, feature: 'offers' },
      {
        id: 'promoCodes',
        href: settingsPath('promo-codes'),
        needs: MANAGE,
        feature: 'promoCodes',
        backendOnly: true,
      },
    ],
  },
  {
    id: 'team',
    icon: 'user',
    pages: [
      { id: 'staff', href: settingsPath('staff'), needs: 'staff.manage' },
      { id: 'roles', href: settingsPath('roles'), needs: 'staff.manage' },
    ],
  },
  {
    id: 'branches',
    icon: 'pin',
    pages: [
      { id: 'branches', href: settingsPath('branches'), needs: 'branches.manage' },
      // The restaurant's Restova package: the owner's, to read (the platform changes it).
      { id: 'plan', href: settingsPath('plan'), needs: 'branches.manage' },
      {
        id: 'modules',
        href: settingsPath('modules'),
        needs: 'branches.manage',
        platformOnly: true,
        feature: 'inventory',
      },
    ],
  },
];

const ALL_PAGES = SETTINGS_TOPICS.flatMap((t) => t.pages);

/**
 * Whether a staff member may open a page (`platform`: a super admin; `has`: the package has a
 * feature, so its pages are there).
 */
export const canOpenPage = (
  page: SettingsSection,
  can: (...permissions: StaffPermission[]) => boolean,
  platform = false,
  has: (feature: PlanFeature) => boolean = () => true,
): boolean =>
  can(page.needs) &&
  (!page.platformOnly || platform) &&
  (!page.feature || has(page.feature)) &&
  (!page.backendOnly || isBackendEnabled());

/**
 * The sections a staff member may open (`can` from useAdminWorkspace; `platform`: a super admin),
 * each with only the pages they may open; empty ones go. A section opens on its first page they
 * may open (`href`).
 */
export const settingsFor = (
  can: (...permissions: StaffPermission[]) => boolean,
  platform = false,
  has: (feature: PlanFeature) => boolean = () => true,
) =>
  SETTINGS_TOPICS.map((topic) => {
    const pages = topic.pages.filter((p) => canOpenPage(p, can, platform, has));
    return { ...topic, pages, href: pages[0]?.href ?? '' };
  }).filter((topic) => topic.pages.length > 0);

/** A settings page's address by its id. */
export const settingsHref = (id: SettingsSectionId): string =>
  ALL_PAGES.find((s) => s.id === id)?.href ?? '';

/** The settings page a pathname is on, if any (none on the overview). */
export function activeSettingsSection(pathname: string): SettingsSectionId | undefined {
  const path = `${pathname.replace(/\/+$/, '')}/`;
  return ALL_PAGES.find((s) => path.startsWith(s.href))?.id;
}

/** A page by its id. */
export const settingsPage = (page: SettingsSectionId): SettingsSection | undefined =>
  ALL_PAGES.find((p) => p.id === page);
