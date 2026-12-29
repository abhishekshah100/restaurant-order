'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { isApiError } from '@/api/client';
import { useAdminBranches } from '@/api/hooks';
import { useHydrated } from '@/hooks/useHydrated';
import {
  useAdminPinSet,
  useAdminStaffKey,
  useAdminToken,
  useLockedStaff,
  useSelectedAdminBranchId,
  useSignOutAdmin,
} from '@/hooks/useAdminSession';
import { ADMIN_PATHS, adminAccess, adminPage } from '@/lib/adminBranches';
import { selectAdminBranch } from '@/lib/adminAuth';
import { askForPassword, loadStaffPage, staffShown, wasSomeoneElse } from '@/lib/staffSwitch';

const loadLockScreen = () => import('./LockScreen');
const LockScreen = dynamic(() => loadLockScreen().then((m) => m.LockScreen), { ssr: false });

/**
 * Guards the admin pages: signed in, and on the dashboard a selected branch among the ones
 * the admin manages (GET /admin/branches; see lib/adminBranches › adminAccess). Shows
 * `fallback` until the page may show (prerender, hydration, loading, redirecting). With nobody
 * signed in but people locked on this device, the locked screen shows in the page's place, so the
 * same person's PIN brings back what every tab was on.
 */
export function AdminAccess({
  children,
  fallback = null,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const hydrated = useHydrated();
  const token = useAdminToken();
  const branches = useAdminBranches();
  const selectedId = useSelectedAdminBranchId();
  const signOut = useSignOutAdmin();
  const pathname = usePathname();
  const router = useRouter();

  const staff = useAdminStaffKey();
  const isLocked = useLockedStaff().length > 0 && token === null;

  const page = adminPage(pathname);
  // An ended session, or one still to choose its own password (the sign-in page asks for it).
  const unauthorized =
    isApiError(branches.error, 'unauthorized') ||
    isApiError(branches.error, 'password_change_required');
  const failed = branches.isError && !unauthorized;
  const decision = useMemo(
    () =>
      adminAccess({
        page,
        signedIn: token !== null,
        branches: branches.data,
        failed,
        unauthorized,
        selectedId,
      }),
    [branches.data, failed, page, selectedId, token, unauthorized],
  );

  useEffect(() => {
    if (!hydrated || isLocked) return;
    if (decision.kind === 'select') selectAdminBranch(decision.branchId);
    if (decision.kind !== 'redirect') return;
    if (decision.signOut) signOut();
    if (decision.select) selectAdminBranch(decision.select);
    router.replace(decision.to);
  }, [decision, hydrated, isLocked, router, signOut]);

  // Downloaded ahead for those who can lock: the screen must lock without internet too.
  const canLock = useAdminPinSet() !== undefined;
  useEffect(() => {
    if (canLock) void loadLockScreen().catch(() => undefined);
  }, [canLock]);

  // Someone else opened this device from another tab: this one starts afresh as theirs (the
  // kitchen screen stays the kitchen's).
  useEffect(() => {
    if (!staff) return;
    if (page === 'dashboard' && wasSomeoneElse(staff)) {
      loadStaffPage(pathname.startsWith(ADMIN_PATHS.kitchen) ? pathname : ADMIN_PATHS.dashboard);
      return;
    }
    staffShown(staff);
  }, [page, pathname, staff]);

  if (hydrated && isLocked) {
    return (
      <LockScreen
        onPassword={(ask) => {
          askForPassword(ask);
          router.push(ADMIN_PATHS.login);
        }}
      />
    );
  }

  return hydrated && decision.kind === 'allow' ? children : fallback;
}
