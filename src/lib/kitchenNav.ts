import type { IconName } from '@/components/ui/Icon/iconNames';
import type { PlanFeature } from '@/api/contracts/platform';
import type { StaffPermission } from '@/types/admin';
import { ADMIN_PATHS } from './adminBranches';

/*
 * The kitchen workspace's navigation (/admin/kitchen-dashboard/): one list for the tabs in its bar.
 * Labels are content keys (kitchen › nav.<id>). Add a kitchen page here and it shows in the bar.
 */

export type KitchenNavId = 'board' | 'printDesk' | 'stock' | 'activity';

export interface KitchenNavItem {
  id: KitchenNavId;
  href: string;
  icon: IconName;
  /** Shown to staff holding any of these at the branch. */
  needs: readonly StaffPermission[];
  /** The package's feature it is (hidden without it). */
  feature?: PlanFeature;
  /** Works only with the backend (hidden on the mock). */
  backend?: true;
}

export const KITCHEN_PATHS = {
  board: ADMIN_PATHS.kitchen,
  printDesk: `${ADMIN_PATHS.kitchen}print-desk/`,
  stock: `${ADMIN_PATHS.kitchen}stock/`,
  activity: `${ADMIN_PATHS.kitchen}activity/`,
} as const;

export const KITCHEN_NAV: readonly KitchenNavItem[] = [
  { id: 'board', href: KITCHEN_PATHS.board, icon: 'chef', needs: ['kitchen.update'] },
  {
    id: 'printDesk',
    href: KITCHEN_PATHS.printDesk,
    icon: 'printer',
    needs: ['kitchen.update'],
    backend: true,
  },
  {
    id: 'stock',
    href: KITCHEN_PATHS.stock,
    icon: 'list',
    needs: ['menu.availability.update'],
    feature: 'kitchenStock',
  },
  {
    id: 'activity',
    href: KITCHEN_PATHS.activity,
    icon: 'history',
    needs: ['kitchen.update'],
    feature: 'kitchenActivity',
  },
];

/**
 * The kitchen pages a staff member may open (`can` from useAdminWorkspace) that the package has
 * (`has`: adminPlan › hasFeature), and the backend's own pages when there is one (`backend`).
 */
export const kitchenNavFor = (
  can: (...permissions: StaffPermission[]) => boolean,
  has: (feature: PlanFeature) => boolean = () => true,
  backend = true,
) =>
  KITCHEN_NAV.filter(
    (item) =>
      can(...item.needs) && (!item.feature || has(item.feature)) && (!item.backend || backend),
  );

/** The kitchen page a pathname is on (with or without its trailing slash); the board by default. */
export function activeKitchenNavId(pathname: string): KitchenNavId {
  const path = `${pathname.replace(/\/+$/, '')}/`;
  return (
    KITCHEN_NAV.find((item) => item.id !== 'board' && path.startsWith(item.href))?.id ?? 'board'
  );
}
