import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { MobileNavMore } from '@/components/admin/shell/MobileNavMore';
import { Sidebar } from '@/components/admin/shell/Sidebar';
import { KitchenAccountDialog } from '@/components/kitchen/shell/KitchenAccountDialog';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Change password beside Sign out (audit M23, T17, decision D5): on a computer (the sidebar), on
 * a phone (More) and in the kitchen (its account sheet), so every role can reach it.
 */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/admin/dashboard/',
}));

// The sheets watch their size; jsdom has no ResizeObserver.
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

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.view'],
} as unknown as AdminBranch;

const show = (children: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {children}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

const counts = {} as Parameters<typeof Sidebar>[0]['counts'];

describe('Change password', () => {
  it('sits beside Sign out in the sidebar', () => {
    const change = vi.fn();
    show(
      <Sidebar
        active={undefined}
        counts={counts}
        time={null}
        adminName="Asha"
        onSwitchBranch={vi.fn()}
        onChangePassword={change}
        onSignOut={vi.fn()}
      />,
    );
    // The sidebar shows from 1024px wide (its stylesheet hides it in the test's window).
    fireEvent.click(screen.getByRole('button', { name: 'Change password', hidden: true }));
    expect(change).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Sign out', hidden: true })).toBeInTheDocument();
  });

  it("is in the phone's More sheet", () => {
    const change = vi.fn();
    const close = vi.fn();
    show(
      <MobileNavMore
        active={undefined}
        counts={counts}
        adminName="Asha"
        onClose={close}
        onSwitchBranch={vi.fn()}
        onEditTabs={vi.fn()}
        onChangePassword={change}
        onSignOut={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(close).toHaveBeenCalled();
    expect(change).toHaveBeenCalledOnce();
  });

  it("is in the kitchen's account sheet", () => {
    const change = vi.fn();
    show(
      <KitchenAccountDialog
        adminName="Asha"
        adminHome={undefined}
        canSwitch={false}
        onClose={vi.fn()}
        onSwitchBranch={vi.fn()}
        onChangePassword={change}
        onSignOut={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Change password/ }));
    expect(change).toHaveBeenCalledOnce();
  });
});
