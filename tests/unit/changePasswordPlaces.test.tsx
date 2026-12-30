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

/** Opens My account (behind the person's name, and a row in More). */
const openAccount = () =>
  fireEvent.click(screen.getByRole('button', { name: /^My account/, hidden: true }));

describe('Change password', () => {
  it('sits beside Sign out in the sidebar’s account menu', () => {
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
    openAccount();
    // The sidebar shows from 1024px wide (its stylesheet hides it in the test's window).
    fireEvent.click(screen.getByRole('button', { name: 'Change password', hidden: true }));
    expect(change).toHaveBeenCalledOnce();
    // Picking one closes the menu.
    expect(screen.queryByRole('button', { name: 'Sign out', hidden: true })).toBeNull();
    openAccount();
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
    openAccount();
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

describe('Lock screen and the PIN', () => {
  const lock = () => ({ pinSet: false, onLock: vi.fn(), onPin: vi.fn() });
  const sidebar = (controls?: ReturnType<typeof lock>) => (
    <Sidebar
      active={undefined}
      counts={counts}
      time={null}
      adminName="Asha"
      onSwitchBranch={vi.fn()}
      lock={controls}
      onChangePassword={vi.fn()}
      onSignOut={vi.fn()}
    />
  );
  const sheet = (controls?: ReturnType<typeof lock>) => (
    <MobileNavMore
      active={undefined}
      counts={counts}
      adminName="Asha"
      onClose={vi.fn()}
      onSwitchBranch={vi.fn()}
      onEditTabs={vi.fn()}
      lock={controls}
      onChangePassword={vi.fn()}
      onSignOut={vi.fn()}
    />
  );

  it.each([
    ['the sidebar', sidebar],
    ["the phone's More sheet", sheet],
  ])('are in %s', (_where, menu) => {
    const controls = lock();
    show(menu(controls));
    fireEvent.click(screen.getByRole('button', { name: 'Lock screen', hidden: true }));
    openAccount();
    fireEvent.click(screen.getByRole('button', { name: 'Set a PIN', hidden: true }));
    expect(controls.onLock).toHaveBeenCalledOnce();
    expect(controls.onPin).toHaveBeenCalledOnce();
  });

  it.each([
    ['the sidebar', sidebar],
    ["the phone's More sheet", sheet],
  ])("aren't in %s for a login that can't have a PIN", (_where, menu) => {
    show(menu());
    openAccount();
    expect(screen.queryByRole('button', { name: /Lock screen|PIN/, hidden: true })).toBeNull();
  });
});
