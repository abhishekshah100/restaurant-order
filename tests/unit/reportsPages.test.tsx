import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { PlanFeature } from '@/api/contracts/platform';
import { CashRegister } from '@/components/admin/cash/CashRegister';
import { KitchenTimesPage } from '@/components/admin/kitchenTimes/KitchenTimesPage';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { MobileNavMore } from '@/components/admin/shell/MobileNavMore';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminNavId } from '@/lib/adminNav';
import type { AdminBranch, StaffPermission } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The reports in one place, on their pages: the Kitchen report's two views and its way to
 * Wastage, the cash register opened on History by a link, and one tile for the reports in the
 * phone's More.
 */

const asked = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useKitchenReport: (...args: unknown[]) => {
    asked(...args);
    return { data: undefined, isError: false };
  },
  useBranchOrders: () => ({ data: { orders: [] }, isError: false }),
  useCashRegister: () => ({
    data: { current: null, lastCounted: null, differenceLimit: 0 },
    isError: false,
  }),
  useCashReport: () => ({ data: undefined, isError: false }),
  useCashDay: () => ({ data: undefined, isError: false }),
}));

// The sheet and the tab strip watch their size and scroll; jsdom does neither.
beforeAll(() => {
  Element.prototype.scrollTo = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
beforeEach(() => {
  window.history.replaceState(null, '', '/admin/dashboard/');
  asked.mockReset();
});

const region = testBranch();
async function show(
  page: React.ReactNode,
  permissions: StaffPermission[],
  features?: PlanFeature[],
) {
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions,
    features,
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {page}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
  await act(async () => {});
}

describe('the Kitchen report', () => {
  it('opens on the times by day, as older links do', async () => {
    window.history.replaceState(null, '', '?from=2026-12-01&to=2026-12-07&station=bar');
    await show(<KitchenTimesPage />, ['reports.view']);
    expect(screen.getByRole('heading', { name: 'Kitchen report', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Times by day' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(asked).toHaveBeenLastCalledWith(region.id, {
      from: '2026-12-01',
      to: '2026-12-07',
      station: 'bar',
    });
  });

  it("shows the kitchen's day under Today so far, and asks for no other days", async () => {
    window.history.replaceState(null, '', '?view=today');
    await show(<KitchenTimesPage />, ['reports.view']);
    expect(await screen.findByLabelText('Today in the kitchen')).toBeInTheDocument();
    expect(screen.getByText('What happened')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Today so far' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    // One title on the page: the kitchen's own isn't repeated.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(asked).not.toHaveBeenCalled();
  });

  it('leads to Wastage only for those who see it, where the package has stock', async () => {
    await show(<KitchenTimesPage />, ['reports.view', 'inventory.view']);
    expect(screen.getByRole('link', { name: 'Wastage' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/inventory\/?\?tab=reports&report=wastage$/),
    );
  });

  it('has no Wastage button without the right, or without stock in the package', async () => {
    await show(<KitchenTimesPage />, ['reports.view']);
    expect(screen.queryByRole('link', { name: 'Wastage' })).toBeNull();
  });

  it('has no Wastage button where the package has no stock', async () => {
    await show(<KitchenTimesPage />, ['reports.view', 'inventory.view'], ['kitchenActivity']);
    expect(screen.queryByRole('link', { name: 'Wastage' })).toBeNull();
  });
});

describe('the cash register', () => {
  const tab = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

  it('opens on Today, or on History from All reports', async () => {
    await show(<CashRegister />, ['cash.manage']);
    expect(tab('Today')).toBe('true');
  });

  it('opens on History by its link, and Today is one tap away', async () => {
    window.history.replaceState(null, '', '?tab=history');
    await show(<CashRegister />, ['cash.manage']);
    expect(tab('History')).toBe('true');
    await act(async () => screen.getByRole('button', { name: 'Today' }).click());
    expect(tab('Today')).toBe('true');
  });
});

describe("the phone's More", () => {
  const more = (active: AdminNavId) => (
    <MobileNavMore
      active={active}
      counts={{}}
      adminName="Asha"
      onClose={vi.fn()}
      onSwitchBranch={vi.fn()}
      onEditTabs={vi.fn()}
      onChangePassword={vi.fn()}
      onSignOut={vi.fn()}
    />
  );
  const OWNER: StaffPermission[] = ['orders.view', 'reports.view', 'audit.view', 'profit.view'];

  it('has one tile for the reports, marked while one of them is open', async () => {
    await show(more('sales'), OWNER);
    expect(screen.getByRole('link', { name: 'All reports' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    for (const name of ['Sales', 'Profit & loss', 'Kitchen report', 'Activity log']) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
  });

  it('marks it as the page itself on All reports, and not on another page', async () => {
    await show(more('reports'), OWNER);
    expect(screen.getByRole('link', { name: 'All reports' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('leaves it unmarked on a page of another group', async () => {
    await show(more('payments'), OWNER);
    expect(screen.getByRole('link', { name: 'All reports' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('link', { name: 'Payments' })).toHaveAttribute('aria-current', 'page');
  });
});
