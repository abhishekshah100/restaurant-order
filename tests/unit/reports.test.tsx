import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlanFeature } from '@/api/contracts/platform';
import { ReportsHub } from '@/components/admin/reports/ReportsHub';
import { canAt } from '@/components/admin/shell/AdminWorkspace';
import {
  ADMIN_NAV,
  activeNavId,
  landingFor,
  moreTiles,
  navFor,
  pageNeeds,
  splitTabs,
  type AdminNavItem,
} from '@/lib/adminNav';
import { reportsFor, type ReportId } from '@/lib/reports';
import type { StaffPermission } from '@/types/admin';
import { ApiTestProvider } from '../apiState';

/* Reports › All reports: who sees which report, and the phone's one tile for them all. */

const workspace = vi.hoisted(() => ({ value: {} as object }));
vi.mock('@/components/admin/shell/AdminWorkspace', async (original) => ({
  ...(await original<object>()),
  useAdminWorkspace: () => workspace.value,
}));

const all = () => true;
const ids = (permissions?: StaffPermission[], features?: PlanFeature[]): ReportId[] =>
  reportsFor(canAt({ permissions }), { features }).flatMap((g) => g.reports.map((r) => r.id));

describe('reportsFor', () => {
  it('lists every report once, in its group', () => {
    const groups = reportsFor(all, {});
    expect(groups.map((g) => g.group)).toEqual(['money', 'kitchen', 'stock', 'staff', 'bookings']);
    expect(groups.find((g) => g.group === 'kitchen')?.reports.map((r) => r.id)).toEqual([
      'kitchen',
      'wastage',
    ]);
    const every = groups.flatMap((g) => g.reports);
    expect(new Set(every.map((r) => r.id)).size).toBe(every.length);
    expect(new Set(every.map((r) => r.href)).size).toBe(every.length);
  });

  it("only offers what the report's own page lets them open", () => {
    for (const report of reportsFor(all, {}).flatMap((g) => g.reports)) {
      const path = report.href.split('?')[0] ?? '';
      expect(activeNavId(path), report.id).toBe(report.page);
      const opens = pageNeeds(path) ?? [];
      for (const permission of report.needs) expect(opens, report.id).toContain(permission);
    }
  });

  it('shows each person theirs, and leaves out groups with none', () => {
    expect(ids(['profit.view'])).toEqual(['profitLoss']);
    expect(ids(['audit.view'])).toEqual(['activity']);
    expect(ids(['inventory.view'])).toEqual([
      'wastage',
      'stockChanges',
      'stockUsage',
      'stockCharts',
    ]);
    expect(ids(['reports.view'])).not.toContain('profitLoss');
    expect(ids([])).toEqual([]);
  });

  it('leaves out what the package does', () => {
    const basic = ids(undefined, ['ordering', 'reports', 'inventory']);
    expect(basic).toContain('stockChanges');
    expect(basic).not.toContain('stockUsage');
    expect(basic).not.toContain('kitchen');
    expect(basic).not.toContain('bookings');
  });
});

describe('the menu', () => {
  it('shows All reports to those with a report to read, not to waiters or the kitchen', () => {
    const has = (permissions: StaffPermission[]) =>
      navFor(canAt({ permissions })).some((i) => i.id === 'reports');
    expect(has(['reports.view'])).toBe(true);
    expect(has(['audit.view'])).toBe(true);
    expect(has(['orders.view', 'orders.take', 'payments.collect'])).toBe(false);
    expect(has(['kitchen.update', 'menu.availability.update'])).toBe(false);
  });

  it('keeps every report page in the menu, but one tile for them in the phone’s More', () => {
    const { more } = splitTabs(ADMIN_NAV);
    const reports = (items: readonly AdminNavItem[]) =>
      items.filter((i) => i.group === 'reports').map((i) => i.id);
    expect(reports(more)).toEqual(['reports', 'sales', 'profitLoss', 'kitchenTimes', 'audit']);
    expect(reports(moreTiles(more))).toEqual(['reports']);
    // All reports itself on the bar: the others show, so none is lost.
    expect(reports(moreTiles(splitTabs(ADMIN_NAV, ['reports']).more))).toContain('sales');
  });

  it('starts someone with one report on that report, not on the list', () => {
    expect(landingFor(canAt({ permissions: ['profit.view'] }))).toBe(
      '/admin/dashboard/profit-loss/',
    );
  });
});

describe('ReportsHub', () => {
  it('links each report under its group', () => {
    workspace.value = { branch: {}, can: canAt({ permissions: ['reports.view', 'orders.view'] }) };
    render(
      <ApiTestProvider>
        <ReportsHub />
      </ApiTestProvider>,
    );
    const kitchen = screen.getByRole('region', { name: 'Kitchen' });
    expect(within(kitchen).getByRole('link', { name: /^Kitchen report/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/kitchen-times/),
    );
    expect(screen.queryByRole('link', { name: /^Profit & loss/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Bookings' })).toBeNull();
  });
});
