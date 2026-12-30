import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlanFeature } from '@/api/contracts/platform';
import { ReportsHub } from '@/components/admin/reports/ReportsHub';
import { canAt } from '@/components/admin/shell/AdminWorkspace';
import { ADMIN_NAV, activeNavId, landingFor, navFor, pageNeeds, splitTabs } from '@/lib/adminNav';
import { reportsFor, type ReportId } from '@/lib/reports';
import type { StaffPermission } from '@/types/admin';
import { ApiTestProvider } from '../apiState';

/* Reports: who sees which report, and the menu's one item for them all. */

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
  it('shows Reports to those with a report to read, not to waiters or the kitchen', () => {
    const has = (permissions: StaffPermission[]) =>
      navFor(canAt({ permissions })).some((i) => i.id === 'reports');
    expect(has(['reports.view'])).toBe(true);
    expect(has(['audit.view'])).toBe(true);
    expect(has(['orders.view', 'orders.take', 'payments.collect'])).toBe(false);
    expect(has(['kitchen.update', 'menu.availability.update'])).toBe(false);
  });

  it('has one item for the reports on the phone, on the bar or in More', () => {
    const own = ['sales', 'profitLoss', 'kitchenTimes', 'audit'];
    for (const chosen of [[], ['reports'] as const]) {
      const { tabs, more } = splitTabs(ADMIN_NAV, chosen);
      const shown = [...tabs, ...more].map((i) => i.id);
      expect(shown.filter((id) => id === 'reports')).toHaveLength(1);
      expect(shown.filter((id) => own.includes(id))).toEqual([]);
    }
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
