import { describe, expect, it } from 'vitest';
import {
  PERMISSION_GROUPS,
  groupsFor,
  neededBy,
  permissionNeeds,
  permissionWord,
  roleDraft,
  roleInput,
  withNeeds,
} from '@/lib/adminRoles';
import type { AdminRole } from '@/types/admin';

/* Settings › Roles & permissions: the permission groups and the role form. */

const waiter: AdminRole = {
  id: '0d0490b6-cd30-45b7-b1a3-20d36c135bb7',
  key: 'waiter',
  name: 'Waiter',
  description: 'Serves the floor',
  system: true,
  permissions: ['orders.view', 'orders.take', 'payments.collect'],
  staff: 3,
};

describe('roles', () => {
  it('groups every permission once', () => {
    const all = PERMISSION_GROUPS.flatMap((g) => g.permissions);
    expect(all).toHaveLength(37);
    expect(new Set(all).size).toBe(37);
    expect(permissionWord('menu.availability.update')).toBe('menu_availability_update');
  });

  it('hides the groups and permissions of what the package leaves out', () => {
    const shown = (features?: string[]) => groupsFor(features).flatMap((g) => g.permissions);
    expect(shown()).toHaveLength(37);
    expect(shown(['ordering', 'reservations'])).toContain('reservations.manage');
    expect(shown(['ordering', 'expenses'])).toEqual(
      expect.arrayContaining(['expenses.manage', 'profit.view']),
    );
    const basic = shown(['ordering']);
    expect(basic).not.toContain('expenses.manage');
    expect(basic).not.toContain('profit.view');
    expect(basic).not.toContain('reservations.manage');
    expect(basic).not.toContain('inventory.view');
    for (const p of ['refunds.give', 'discounts.give', 'tables.assign', 'reports.view'] as const) {
      expect(basic).not.toContain(p);
    }
    for (const p of ['audit.view', 'rota.plan', 'attendance.fix'] as const) {
      expect(basic).not.toContain(p);
    }
    const premium = shown(['refunds', 'discounts', 'assignWaiter', 'reports', 'activityLog']);
    expect(premium).toEqual(expect.arrayContaining(['refunds.give', 'reports.view', 'audit.view']));
    expect(premium).not.toContain('rota.plan');
    expect(basic).toContain('orders.cancel');
  });

  it('offers "Add and remove branches" only in the Admin role, which covers the restaurant', () => {
    const shown = (own: boolean) => groupsFor(undefined, own).flatMap((g) => g.permissions);
    expect(shown(false)).toContain('branches.manage');
    expect(shown(true)).not.toContain('branches.manage');
    expect(shown(true)).toHaveLength(36);
    const admin: AdminRole = { ...waiter, permissions: ['orders.view', 'branches.manage'] };
    expect(roleDraft(admin).permissions).toContain('branches.manage');
    expect(roleDraft(admin, 'Admin (copy)').permissions).toEqual(['orders.view']);
  });

  it('opens a copy of a role under a new name, and sends the permissions in order', () => {
    const draft = roleDraft(waiter, 'Waiter (copy)');
    expect(draft).toEqual({
      name: 'Waiter (copy)',
      description: 'Serves the floor',
      permissions: ['orders.view', 'orders.take', 'payments.collect'],
    });
    const input = roleInput({
      ...draft,
      name: '  Head waiter ',
      permissions: ['refunds.give', 'payments.collect', 'orders.view'],
    });
    expect(input).toEqual({
      name: 'Head waiter',
      description: 'Serves the floor',
      permissions: ['orders.view', 'payments.collect', 'refunds.give'],
    });
    expect(roleDraft()).toEqual({ name: '', description: '', permissions: [] });
  });

  it('switches on what a permission needs, and keeps it on while anything needs it', () => {
    const needs = permissionNeeds([
      { key: 'kitchen.update', description: '', needs: ['orders.view'] },
      { key: 'menu.manage', description: '', needs: ['menu.availability.update'] },
      { key: 'orders.view', description: '', needs: [] },
    ]);
    expect(withNeeds(['kitchen.update'], needs)).toEqual(['kitchen.update', 'orders.view']);
    expect(neededBy('orders.view', ['orders.view', 'kitchen.update'], needs)).toEqual([
      'kitchen.update',
    ]);
    expect(neededBy('orders.view', ['orders.view'], needs)).toEqual([]);
  });
});
