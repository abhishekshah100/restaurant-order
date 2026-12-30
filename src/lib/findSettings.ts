import type { PlanFeature } from '@/api/contracts/platform';
import { isBackendEnabled } from '@/api/backend';
import type { IconName } from '@/components/ui/Icon/iconNames';
import type { StaffPermission } from '@/types/admin';
import { ADMIN_LINKS, navFor, qrCodesPath, type AdminNavId } from './adminNav';
import { settingsFor, type SettingsSectionId, type SettingsTopicId } from './adminSettings';

/*
 * The settings staff can go straight to ("Wi-Fi", "service charge", "last order"), from Find a
 * setting and the search box at the top. Each has its name and other words for it in content
 * (common › adminSettings.find.items.<id>), the page it's on and, where that page holds more, the
 * id of its part (`at`): the page brings it into view, opening it if it's folded away
 * (settings/shared/SettingsFold). A few are kept on the page they're about (KEPT_ELSEWHERE).
 */

interface OnPage {
  id: string;
  page: SettingsSectionId;
  at?: string;
}

const ON_PAGES = [
  { id: 'name', page: 'details', at: 'branch-name' },
  { id: 'address', page: 'details', at: 'branch-address' },
  { id: 'phone', page: 'details', at: 'branch-phone' },
  { id: 'photo', page: 'details', at: 'branch-photo' },
  { id: 'tagline', page: 'details', at: 'tagline' },
  { id: 'orderNumbers', page: 'details', at: 'order-numbers' },
  { id: 'region', page: 'details', at: 'region' },
  { id: 'wifi', page: 'help', at: 'help-wifi-name' },
  { id: 'social', page: 'help', at: 'social-links' },
  { id: 'faqs', page: 'help', at: 'faqs' },
  { id: 'legal', page: 'legal' },
  { id: 'hours', page: 'hours' },
  { id: 'lastOrder', page: 'hours', at: 'last-orders' },
  { id: 'specialDates', page: 'hours', at: 'special-dates' },
  { id: 'modeHours', page: 'hours', at: 'mode-hours' },
  { id: 'floorPlan', page: 'floorPlan' },
  { id: 'stations', page: 'stations' },
  { id: 'services', page: 'services' },
  { id: 'links', page: 'services', at: 'ordering-links' },
  { id: 'guestChanges', page: 'services', at: 'guest-changes' },
  { id: 'cleanTables', page: 'services', at: 'clean-tables' },
  { id: 'pickup', page: 'pickup' },
  { id: 'delivery', page: 'delivery' },
  { id: 'payments', page: 'payments' },
  { id: 'payScreens', page: 'payments', at: 'by-screen' },
  { id: 'tax', page: 'tax' },
  { id: 'taxRate', page: 'tax', at: 'tax-rates' },
  { id: 'serviceCharge', page: 'tax', at: 'service-charge' },
  { id: 'invoices', page: 'tax', at: 'invoices' },
  { id: 'billRules', page: 'tax', at: 'bill-rules' },
  { id: 'paymentQrs', page: 'paymentQrs' },
  { id: 'photos', page: 'photos' },
  { id: 'offers', page: 'offers' },
  { id: 'promoCodes', page: 'promoCodes' },
  { id: 'staff', page: 'staff' },
  { id: 'roles', page: 'roles' },
  { id: 'branches', page: 'branches' },
  { id: 'plan', page: 'plan' },
  { id: 'modules', page: 'modules' },
] as const satisfies readonly OnPage[];

interface Elsewhere {
  id: string;
  /** The page of the nav it's kept on. */
  nav: AdminNavId;
  href: string;
  needs: StaffPermission;
}

/** Settings of one page of the app, kept there; all need the server. */
const KEPT_ELSEWHERE = [
  {
    id: 'bookingRules',
    nav: 'reservations',
    href: ADMIN_LINKS.bookingRules,
    needs: 'branch.settings.manage',
  },
  { id: 'tableQrs', nav: 'tables', href: qrCodesPath(), needs: 'tables.manage' },
  { id: 'cashDifference', nav: 'cash', href: ADMIN_LINKS.cashHistory, needs: 'cash.review' },
  {
    id: 'purchaseRules',
    nav: 'purchasing',
    href: ADMIN_LINKS.purchaseSettings,
    needs: 'purchase.approve',
  },
  { id: 'shiftTypes', nav: 'team', href: ADMIN_LINKS.rota, needs: 'rota.plan' },
] as const satisfies readonly Elsewhere[];

export type FindableId = (typeof ON_PAGES)[number]['id'] | (typeof KEPT_ELSEWHERE)[number]['id'];

/** With the section of Settings it's in, or the page of the nav it's kept on. */
export type FindableSetting = { id: FindableId; href: string; icon: IconName } & (
  { topic: SettingsTopicId } | { nav: AdminNavId }
);

/** The part of its page the address asks for (?at=service-charge), once. */
export const PART_PARAM = 'at';

/** Every setting this person may change here, by the section it's in. */
export function findableSettings(
  can: (...permissions: StaffPermission[]) => boolean,
  isOff: (id: AdminNavId) => boolean,
  platform: boolean,
  has: (feature: PlanFeature) => boolean,
): FindableSetting[] {
  const items: readonly OnPage[] = ON_PAGES;
  const inSettings = settingsFor(can, platform, has).flatMap((topic) =>
    topic.pages.flatMap((page) =>
      items
        .filter((item) => item.page === page.id)
        .map((item) => ({
          id: item.id as FindableId,
          href: item.at ? `${page.href}?${PART_PARAM}=${item.at}` : page.href,
          icon: topic.icon,
          topic: topic.id,
        })),
    ),
  );
  const pages = navFor(can, isOff);
  const elsewhere = KEPT_ELSEWHERE.flatMap((item) => {
    const page = pages.find((p) => p.id === item.nav);
    return page && isBackendEnabled() && can(item.needs)
      ? [{ id: item.id, href: item.href, icon: page.icon, nav: item.nav }]
      : [];
  });
  return [...inSettings, ...elsewhere];
}
