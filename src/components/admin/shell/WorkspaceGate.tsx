'use client';

import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminBranches, useBranchList, useContent } from '@/api/hooks';
import { branchConfigQuery, branchesQuery } from '@/api/queries';
import { useSelectedAdminBranchId } from '@/hooks/useAdminSession';
import { joinBranch } from '@/lib/branchParts';
import { AdminAccess } from '../AdminAccess';
import { AdminWorkspaceProvider } from './AdminWorkspace';
import { SessionRenewal } from './SessionRenewal';
import styles from './WorkspaceGate.module.css';

/** The selected branch (and its region rules) for the frame; nothing until it's known. */
function Workspace({
  children,
  fallback,
  titleBrand,
}: {
  children: ReactNode;
  fallback: ReactNode;
  titleBrand?: string;
}) {
  const adminBranches = useAdminBranches().data;
  const { branches: regions, live } = useBranchList();
  const selectedId = useSelectedAdminBranchId();
  const summary = regions.find((b) => b.id === selectedId);
  // The list is the chosen branch's restaurant's (api/branchScope): a branch of another one
  // chosen since, it's read again for it (once).
  const client = useQueryClient();
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!live || !selectedId || summary || askedFor.current === selectedId) return;
    askedFor.current = selectedId;
    void client.invalidateQueries({ queryKey: branchesQuery().queryKey, exact: true });
  }, [client, live, selectedId, summary]);
  // Its rules (currency, taxes, payments) for every admin page: read before the frame shows.
  const config = useQuery({ ...branchConfigQuery(summary?.id ?? ''), enabled: !!summary }).data;
  const region = useMemo(
    () => (summary && config ? joinBranch(summary, config) : undefined),
    [summary, config],
  );
  // Through a failed refresh of the admin's branches, the region data stands in.
  const branch = adminBranches?.find((b) => b.id === selectedId) ?? region;
  if (!branch || !region) return fallback;
  return (
    <AdminWorkspaceProvider
      branch={branch}
      region={region}
      canSwitch={(adminBranches?.length ?? 0) > 1}
      titleBrand={titleBrand}
    >
      {children}
    </AdminWorkspaceProvider>
  );
}

/** The page's colours while the session and branch are checked, so nothing flashes. */
function ShellFallback() {
  const t = useContent('common');
  return (
    <div className={styles.fallback} aria-busy="true">
      <span className="visually-hidden" role="status">
        {t('adminShell.loading')}
      </span>
    </div>
  );
}

/**
 * A staff workspace in one branch: signed in with a selected branch (AdminAccess), then the
 * branch for everything inside (useAdminWorkspace). The admin shell and the kitchen's both
 * sit inside it; `fallback` shows until it's ready.
 */
export function WorkspaceGate({
  children,
  fallback = <ShellFallback />,
  titleBrand,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  titleBrand?: string;
}) {
  return (
    <AdminAccess fallback={fallback}>
      <Workspace fallback={fallback} titleBrand={titleBrand}>
        <SessionRenewal />
        {children}
      </Workspace>
    </AdminAccess>
  );
}
