import type { RolesResponse } from '@/api/contracts';
import type { AdminRole, StaffPermission } from '@/types/admin';

/*
 * Settings › Roles & permissions: the permissions grouped the way staff think of the work, and
 * the role form. Permission keys have dots ("orders.view"); their words are keyed without
 * (common › adminSettings.roles.permissions.orders_view).
 */

export type PermissionGroupId =
  'service' | 'kitchen' | 'manage' | 'inventory' | 'purchasing' | 'menu' | 'branch' | 'staff';

export const PERMISSION_GROUPS: readonly {
  id: PermissionGroupId;
  permissions: readonly StaffPermission[];
  /** Shown only while the restaurant has this optional module. */
  feature?: 'inventory';
}[] = [
  {
    id: 'service',
    permissions: [
      'orders.view',
      'orders.take',
      'tables.move',
      'tables.qr',
      'service.respond',
      'payments.collect',
      'cash.manage',
    ],
  },
  { id: 'kitchen', permissions: ['kitchen.update', 'menu.availability.update'] },
  {
    id: 'manage',
    permissions: [
      'orders.cancel',
      'refunds.give',
      'discounts.give',
      'tables.assign',
      'reservations.manage',
      'reports.view',
      'audit.view',
      'cash.review',
      'expenses.manage',
      'profit.view',
      'rota.plan',
      'attendance.fix',
    ],
  },
  {
    id: 'inventory',
    permissions: [
      'inventory.view',
      'inventory.manage',
      'inventory.adjust',
      'inventory.wastage',
      'inventory.count',
    ],
    feature: 'inventory',
  },
  {
    id: 'purchasing',
    permissions: [
      'purchase.view',
      'purchase.manage',
      'purchase.approve',
      'purchase.receive',
      'purchase.pay',
    ],
    feature: 'inventory',
  },
  { id: 'menu', permissions: ['menu.manage', 'tables.manage'] },
  {
    id: 'branch',
    permissions: ['branch.status.update', 'branch.settings.manage', 'branches.manage'],
  },
  { id: 'staff', permissions: ['staff.manage'] },
];

/** Permissions of a feature the package can leave out: shown only while it has it. */
const PERMISSION_FEATURES: Partial<Record<StaffPermission, string>> = {
  'refunds.give': 'refunds',
  'discounts.give': 'discounts',
  'cash.manage': 'cashRegister',
  'cash.review': 'cashRegister',
  'expenses.manage': 'expenses',
  'profit.view': 'expenses',
  'tables.assign': 'assignWaiter',
  'reservations.manage': 'reservations',
  'reports.view': 'reports',
  'audit.view': 'activityLog',
  'rota.plan': 'shifts',
  'attendance.fix': 'shifts',
};

/**
 * Works only in a role held across the whole restaurant (the built-in Admin's); the restaurant's
 * own roles are held at one branch, so their form doesn't offer it.
 */
const RESTAURANT_WIDE: readonly StaffPermission[] = ['branches.manage'];

/**
 * The groups a role form shows: those of modules the restaurant doesn't have stay hidden, and so
 * do permissions of features its package leaves out (a role keeps them for when they're back).
 * Without `features` (the mock): all. `own`: one of the restaurant's own roles.
 */
export const groupsFor = (features: readonly string[] | undefined, own = false) => {
  const has = (feature: string | undefined) => !feature || !features || features.includes(feature);
  return PERMISSION_GROUPS.filter((g) => has(g.feature)).map((g) => ({
    ...g,
    permissions: g.permissions.filter(
      (p) => has(PERMISSION_FEATURES[p]) && !(own && RESTAURANT_WIDE.includes(p)),
    ),
  }));
};

/** The content key of a permission's words: "orders.view" → "orders_view". */
export const permissionWord = (key: StaffPermission) => key.replace(/\./g, '_') as PermissionWord;

export type PermissionWord =
  | 'branch_status_update'
  | 'branch_settings_manage'
  | 'branches_manage'
  | 'staff_manage'
  | 'rota_plan'
  | 'attendance_fix'
  | 'menu_manage'
  | 'menu_availability_update'
  | 'tables_manage'
  | 'tables_assign'
  | 'tables_move'
  | 'tables_qr'
  | 'orders_view'
  | 'orders_take'
  | 'orders_cancel'
  | 'refunds_give'
  | 'discounts_give'
  | 'payments_collect'
  | 'cash_manage'
  | 'cash_review'
  | 'expenses_manage'
  | 'profit_view'
  | 'service_respond'
  | 'kitchen_update'
  | 'reservations_manage'
  | 'reports_view'
  | 'audit_view'
  | 'inventory_view'
  | 'inventory_manage'
  | 'inventory_adjust'
  | 'inventory_wastage'
  | 'inventory_count'
  | 'purchase_view'
  | 'purchase_manage'
  | 'purchase_approve'
  | 'purchase_receive'
  | 'purchase_pay';

export interface RoleDraft {
  name: string;
  description: string;
  permissions: StaffPermission[];
  /** With `discounts.give`: the most its staff may take off by hand (basis points). */
  discountLimitBp?: number;
}

/** The form for a new role, one to change, or a copy of one ("Copy of Waiter"). */
export function roleDraft(from?: AdminRole, copyName?: string): RoleDraft {
  return {
    name: copyName ?? from?.name ?? '',
    description: from?.description ?? '',
    permissions: (from?.permissions ?? []).filter(
      (p) => copyName === undefined || !RESTAURANT_WIDE.includes(p),
    ),
    ...(from?.discountLimitBp !== undefined ? { discountLimitBp: from.discountLimitBp } : {}),
  };
}

/** The request for a checked form, its permissions in the catalog's order. */
export function roleInput(draft: RoleDraft) {
  const order = PERMISSION_GROUPS.flatMap((g) => g.permissions);
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    permissions: order.filter((p) => draft.permissions.includes(p)),
    // Only with discounts: a role without them gives nothing off.
    ...(draft.discountLimitBp !== undefined
      ? {
          discountLimitBp: draft.permissions.includes('discounts.give') ? draft.discountLimitBp : 0,
        }
      : {}),
  };
}

/** What each permission needs (GET …/roles): the server saves a role with those too. */
export type PermissionNeeds = ReadonlyMap<StaffPermission, readonly StaffPermission[]>;

export const permissionNeeds = (catalog: RolesResponse['permissions']): PermissionNeeds =>
  new Map(catalog.map((p) => [p.key, p.needs]));

/** The permissions with everything they need (as the server will save them). */
export function withNeeds(
  permissions: Iterable<StaffPermission>,
  needs: PermissionNeeds,
): StaffPermission[] {
  const held = new Set<StaffPermission>();
  const add = (p: StaffPermission) => {
    if (held.has(p)) return;
    held.add(p);
    needs.get(p)?.forEach(add);
  };
  for (const p of permissions) add(p);
  return [...held];
}

/** The ticked permissions that need this one (it stays on while any of them is). */
export const neededBy = (
  permission: StaffPermission,
  permissions: readonly StaffPermission[],
  needs: PermissionNeeds,
) => permissions.filter((p) => p !== permission && needs.get(p)?.includes(permission));
