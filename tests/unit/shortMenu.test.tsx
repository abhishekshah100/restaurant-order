import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PageSwitch } from '@/components/admin/shell/PageSwitch';
import { AdminWorkspaceProvider, canAt } from '@/components/admin/shell/AdminWorkspace';
import { MobileNav } from '@/components/admin/shell/MobileNav';
import { Sidebar } from '@/components/admin/shell/Sidebar';
import {
  ADMIN_NAV,
  isOwner,
  menuFor,
  navFor,
  OWNER_TABS,
  pairFor,
  parentFor,
  shownNavId,
  splitTabs,
  type AdminNavId,
  type AdminNavItem,
} from '@/lib/adminNav';
import type { AdminBranch, StaffPermission } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The short menu: a page that belongs to another is opened from there. Nobody loses a page, an
 * owner has 13 items for 20 pages, and what waits on a page inside another still shows.
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin/dashboard/',
}));

beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const ids = (items: readonly AdminNavItem[]) => items.map((i) => i.id);
const pagesWith = (permissions: StaffPermission[]) => navFor(canAt({ permissions }));
const at = (page: string) => `/admin/dashboard/${page}`;

/** What a manager holds, as far as the menu goes (all but the owner's). */
const MANAGER: StaffPermission[] = [
  'orders.view',
  'reservations.manage',
  'kitchen.update',
  'payments.collect',
  'reports.view',
  'cash.manage',
  'refunds.give',
  'expenses.manage',
  'menu.manage',
  'inventory.view',
  'purchase.view',
  'rota.plan',
  'branch.settings.manage',
];

const counts = {
  service: { waiterCalls: 2, billRequests: 1, readyToServe: 4, unpaid: 0 },
};

describe('menuFor', () => {
  it('gives an owner 13 items for 20 pages', () => {
    expect(ADMIN_NAV).toHaveLength(20);
    expect(ids(menuFor(ADMIN_NAV, true))).toEqual([
      'home',
      'tables',
      'orders',
      'reservations',
      'kitchen',
      'payments',
      'cash',
      'expenses',
      'menu',
      'inventory',
      'team',
      'reports',
      'settings',
    ]);
  });

  it('knows an owner by managing the staff, so an Admin of one branch is one too', () => {
    expect(isOwner(canAt({ permissions: ['staff.manage'] }))).toBe(true);
    expect(isOwner(canAt({ permissions: MANAGER }))).toBe(false);
  });

  it('keeps Requests for everyone else', () => {
    expect(ids(menuFor(pagesWith(MANAGER), false))).toContain('requests');
    expect(ids(menuFor(pagesWith(['orders.view']), false))).toEqual([
      'home',
      'tables',
      'orders',
      'requests',
    ]);
  });

  it('leaves a page on its own for someone who can’t open its parent', () => {
    expect(ids(menuFor(pagesWith(['orders.cancel']), false))).toEqual(['refunds']);
    expect(ids(menuFor(pagesWith(['purchase.view']), false))).toEqual(['purchasing']);
  });

  it('never loses a page: each is in the menu, or its parent is', () => {
    for (const permission of new Set(ADMIN_NAV.flatMap((i) => i.needs ?? []))) {
      const pages = pagesWith([permission]);
      for (const owner of [true, false]) {
        const menu = menuFor(pages, owner);
        for (const page of pages) {
          expect(ids(menu), `${page.id} with ${permission}`).toContain(shownNavId(menu, page.id));
        }
      }
    }
  });

  it('counts what waits on the pages inside: an owner’s Home has the requests', () => {
    const badge = (items: readonly AdminNavItem[], id: AdminNavId) =>
      items.find((i) => i.id === id)?.badge?.(counts);
    expect(badge(menuFor(ADMIN_NAV, true), 'home')).toBe(3);
    expect(badge(menuFor(ADMIN_NAV, true), 'orders')).toBe(4);
    expect(badge(menuFor(ADMIN_NAV, false), 'home')).toBeUndefined();
    // Requests on the bar counts its own: not twice.
    const { tabs } = splitTabs(ADMIN_NAV, ['home', 'requests'], true);
    expect(badge(tabs, 'home')).toBeUndefined();
    expect(badge(tabs, 'requests')).toBe(3);
  });
});

describe("the phone's bar and More", () => {
  it('gives an owner Home, Orders, Payments and Reports, and nine tiles', () => {
    const { tabs, more } = splitTabs(ADMIN_NAV, OWNER_TABS, true);
    expect(ids(tabs)).toEqual(['home', 'orders', 'payments', 'reports']);
    expect(ids(more)).toEqual([
      'tables',
      'reservations',
      'kitchen',
      'cash',
      'expenses',
      'menu',
      'inventory',
      'team',
      'settings',
    ]);
  });

  it('keeps a page someone put on their bar, though the menu has it inside another', () => {
    const { tabs, more } = splitTabs(ADMIN_NAV, ['tables', 'sales', 'refunds', 'requests'], true);
    expect(ids(tabs)).toEqual(['tables', 'requests', 'refunds', 'sales']);
    expect(ids(more)).toEqual(expect.arrayContaining(['home', 'payments', 'reports']));
  });
});

describe('between the pages', () => {
  it('switches Payments and Refunds, Stock and Purchases, only on the pages themselves', () => {
    const pair = pairFor(ADMIN_NAV, at('refunds/'));
    expect(pair?.value).toBe('refunds');
    expect(ids(pair?.items ?? [])).toEqual(['payments', 'refunds']);
    expect(ids(pairFor(ADMIN_NAV, at('inventory'))?.items ?? [])).toEqual([
      'inventory',
      'purchasing',
    ]);
    expect(pairFor(ADMIN_NAV, at('payments/history/'))).toBeUndefined();
    expect(pairFor(ADMIN_NAV, at('sales/'))).toBeUndefined();
    // Only one of the two is theirs: nothing to switch.
    expect(pairFor(pagesWith(['payments.collect']), at('payments/'))).toBeUndefined();
  });

  it('goes back to the page it was opened from', () => {
    expect(parentFor(ADMIN_NAV, true, at('sales/'))?.id).toBe('reports');
    expect(parentFor(ADMIN_NAV, true, at('requests/'))?.id).toBe('home');
    // Requests is in everyone else's menu; the switch is the way back from Refunds.
    expect(parentFor(ADMIN_NAV, false, at('requests/'))).toBeUndefined();
    expect(parentFor(ADMIN_NAV, true, at('refunds/'))).toBeUndefined();
    expect(parentFor(ADMIN_NAV, true, at('orders/'))).toBeUndefined();
    expect(parentFor(ADMIN_NAV, true, at('orders/history/'))).toBeUndefined();
  });
});

const region = testBranch();
const show = (children: React.ReactNode, permissions?: StaffPermission[]) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider
        branch={
          {
            id: region.id,
            name: region.name,
            shortName: region.shortName,
            permissions,
          } as unknown as AdminBranch
        }
        region={region}
        canSwitch={false}
      >
        {children}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

describe('on screen', () => {
  const sidebar = (active: AdminNavId) => (
    <Sidebar
      active={active}
      counts={counts}
      time={null}
      adminName="Asha"
      onSwitchBranch={vi.fn()}
      onChangePassword={vi.fn()}
      onSignOut={vi.fn()}
    />
  );
  const link = (name: string | RegExp) => screen.queryByRole('link', { name, hidden: true });

  it('marks Reports in the sidebar while a report is open', () => {
    show(sidebar('sales'), ['staff.manage', ...MANAGER]);
    expect(link('Reports')).toHaveAttribute('aria-current', 'true');
    expect(link('Sales')).toBeNull();
    expect(link('Staff')).toBeInTheDocument();
    expect(link(/^Requests/)).toBeNull();
    expect(link(/^Home.*3 open/)).toBeInTheDocument();
  });

  it('closes the account menu on Escape and on a tap elsewhere', () => {
    show(sidebar('home'), MANAGER);
    const account = screen.getByRole('button', { name: /^My account/, hidden: true });
    // Shown as on a computer (jsdom has a phone's styles): only what's shown can take the focus.
    account.closest('aside')!.style.display = 'flex';
    const signOut = () => screen.queryByRole('button', { name: 'Sign out', hidden: true });
    expect(signOut()).toBeNull();
    fireEvent.click(account);
    expect(signOut()).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(signOut()).toBeNull();
    expect(account).toHaveFocus();
    fireEvent.click(account);
    fireEvent.pointerDown(document.body);
    expect(signOut()).toBeNull();
  });

  it.each([
    ['an owner', ['staff.manage', ...MANAGER], ['Home', 'Orders', 'Payments', 'Reports']],
    ['a manager', MANAGER, ['Home', 'Tables', 'Orders', 'Requests']],
  ] as [string, StaffPermission[], string[]][])(
    'starts the phone bar of %s on their own pages',
    (_who, permissions, names) => {
      show(
        <MobileNav
          active="profitLoss"
          counts={{}}
          adminName="Asha"
          moreOpen={false}
          onMoreOpenChange={vi.fn()}
          onSwitchBranch={vi.fn()}
          onChangePassword={vi.fn()}
          onSignOut={vi.fn()}
        />,
        permissions,
      );
      const links = within(screen.getByRole('navigation')).getAllByRole('link');
      expect(links.map((l) => l.textContent)).toEqual(names);
    },
  );

  it('switches between two pages by plain links', () => {
    const pair = pairFor(ADMIN_NAV, at('purchasing/'))!;
    show(<PageSwitch {...pair} />);
    expect(screen.getByRole('link', { name: 'Purchases' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Stock' })).toHaveAttribute(
      'href',
      expect.stringMatching(/inventory/),
    );
  });
});
