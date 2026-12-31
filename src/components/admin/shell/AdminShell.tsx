'use client';

import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useServiceSummary, useContent, useInventoryAlerts, useRotaRequests } from '@/api/hooks';
import { isBackendEnabled } from '@/api/backend';
import { useAdminName, useAdminPinSet, useLockAdmin } from '@/hooks/useAdminSession';
import { useNow } from '@/hooks/useNow';
import {
  INVENTORY_READERS,
  activeNavId,
  isOwner,
  landingFor,
  navFor,
  pageNeeds,
  pairFor,
  parentFor,
} from '@/lib/adminNav';
import { hasFeature, offFeature, planNotice } from '@/lib/adminPlan';
import { useAdminWorkspace } from './AdminWorkspace';
import { MobileNav } from './MobileNav';
import { NoAccess } from './NoAccess';
import { PlanBanner, PlanEnded } from './PlanScreens';
import { PageSwitch } from './PageSwitch';
import { ShellBackProvider } from './ShellBack';
import { ShellHeader } from './ShellHeader';
import { StaffSearch } from './StaffSearch';
import { Sidebar } from './Sidebar';
import { useShellActions } from './useShellActions';
import { useAlertsSetting, useServiceAlerts } from './useServiceAlerts';
import { IdleSignOut } from './IdleSignOut';
import { ReceiptPrintProvider } from './ReceiptPrints';
import { TicketPrintProvider } from './TicketPrints';
import { WorkspaceGate } from './WorkspaceGate';
import styles from './AdminShell.module.css';
import { useBranchEvents } from '@/api/liveEvents';
import { LoadingSignal } from '@/components/layout/GlobalLoader';

// Downloaded the first time it opens.
const ChangePasswordDialog = dynamic(
  () => import('../ChangePasswordDialog').then((m) => m.ChangePasswordDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

const PinDialog = dynamic(() => import('../PinDialog').then((m) => m.PinDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/** The frame inside the workspace: navigation for every screen size, the bar and the page. */
function ShellFrame({ children }: { children: ReactNode }) {
  const t = useContent('common');
  const pathname = usePathname();
  const { branch, clock, can, isOff } = useAdminWorkspace();
  const adminName = useAdminName();
  const { signOut, switchBranch } = useShellActions();
  // The floor's counts and live changes, for those who may see the floor: just what the bar
  // needs, not the whole board (pages that show the board read it themselves).
  const floorId = can('orders.view') ? branch.id : undefined;
  const { data: service, refetch: readService } = useServiceSummary(floorId);
  // What's low or out, for staff with inventory, where the package has it (backend only: the
  // mock keeps no stock).
  const stock = useInventoryAlerts(
    branch.id,
    isBackendEnabled() && hasFeature(branch, 'inventory') && can(...INVENTORY_READERS),
  ).data;
  // Time off and swaps waiting, for those who plan the rota, where the package has shifts.
  const rotaWaiting = useRotaRequests(
    branch.id,
    isBackendEnabled() && hasFeature(branch, 'shifts') && can('rota.plan'),
  ).data?.waiting;
  const counts = useMemo(
    () => ({ service: service?.counts, stock, rotaRequests: rotaWaiting }),
    [service?.counts, stock, rotaWaiting],
  );
  // What changes at the branch is read again at once (and the pages poll rarely meanwhile).
  useBranchEvents(can('orders.view', 'inventory.view') ? branch.id : undefined);
  // A chime, a vibration and a toast for what's new on the floor (an order, food ready, a call…).
  const [alertsOn, setAlertsOn] = useAlertsSetting();
  const alertsNeedTap = useServiceAlerts(service, alertsOn, readService);
  const now = useNow();
  const [moreOpen, setMoreOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  // Lock and the PIN, for those who can have one; Lock without one asks for it first.
  const [pinOpen, setPinOpen] = useState(false);
  const pinSet = useAdminPinSet();
  const lockAdmin = useLockAdmin();
  const lock =
    pinSet === undefined
      ? undefined
      : {
          pinSet,
          onLock: () => (pinSet ? lockAdmin(branch.shortName) : setPinOpen(true)),
          onPin: () => setPinOpen(true),
        };
  const active = activeNavId(pathname);
  // A page the short menu leaves out: the switch beside its pair, or the way back to where it's opened.
  const pages = navFor(can, isOff);
  const pair = pairFor(pages, pathname);
  const parent = parentFor(pages, isOwner(can), pathname);
  const time = now ? clock.time(now) : null;
  // A page opened by its link that their role here doesn't include.
  const needs = pageNeeds(pathname);
  const allowed = !needs || can(...needs);
  // A page of a feature the package leaves out (hidden from the nav, opened by its link).
  const off = offFeature(branch, active) !== undefined;
  // Home that isn't theirs (the kitchen, say), or a page the package leaves out: on to where
  // they start, when there's somewhere.
  const router = useRouter();
  const landing = (active === 'home' && !allowed) || off ? landingFor(can) : undefined;
  // Not theirs because the plan ended or the account is paused.
  const notice = planNotice(branch.plan);
  // Finishing up after a suspension too: the pages that closed say why.
  // …and a branch locked for being over the package's branches.
  const ended =
    notice?.kind === 'expired' ||
    notice?.kind === 'suspended' ||
    notice?.kind === 'finishing' ||
    notice?.kind === 'branchLocked';
  useEffect(() => {
    if (landing) router.replace(landing);
  }, [landing, router]);

  return (
    <ShellBackProvider>
      <div className={styles.shell}>
        <IdleSignOut branchName={branch.shortName} />
        <Sidebar
          active={active}
          counts={counts}
          time={time}
          adminName={adminName}
          onSwitchBranch={switchBranch}
          lock={lock}
          onChangePassword={() => setPasswordOpen(true)}
          onSignOut={signOut}
        />
        <div className={styles.body}>
          <ShellHeader
            title={t(`adminShell.nav.${active ?? 'home'}`)}
            parent={parent && { href: parent.href, label: t(`adminShell.nav.${parent.id}`) }}
            menuActive={active === 'menu'}
            time={time}
            adminName={adminName}
            onOpenMore={() => setMoreOpen(true)}
            onSearch={openSearch}
            alerts={{
              on: alertsOn,
              needsTap: alertsNeedTap,
              onToggle: () => setAlertsOn(!alertsOn),
            }}
          />
          <main id="main" className={styles.main}>
            <PlanBanner />
            {pair && <PageSwitch {...pair} />}
            {off ? null : allowed ? (
              children
            ) : landing ? null : ended ? (
              <PlanEnded />
            ) : (
              <NoAccess />
            )}
          </main>
        </div>
        <MobileNav
          active={active}
          counts={counts}
          adminName={adminName}
          moreOpen={moreOpen}
          onMoreOpenChange={setMoreOpen}
          onSwitchBranch={switchBranch}
          lock={lock}
          onChangePassword={() => setPasswordOpen(true)}
          onSignOut={signOut}
        />
        <StaffSearch open={searchOpen} onOpen={openSearch} onClose={() => setSearchOpen(false)} />
        {pinOpen && <PinDialog onClose={() => setPinOpen(false)} />}
        {passwordOpen && <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />}
      </div>
    </ShellBackProvider>
  );
}

/**
 * Every /admin/dashboard/ page: the branch workspace (WorkspaceGate), then the navigation, the
 * bar and the page. Rendered once by the route's layout, so it stays put while the admin moves
 * between pages.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <WorkspaceGate>
      <TicketPrintProvider>
        <ReceiptPrintProvider>
          <ShellFrame>{children}</ShellFrame>
        </ReceiptPrintProvider>
      </TicketPrintProvider>
    </WorkspaceGate>
  );
}
