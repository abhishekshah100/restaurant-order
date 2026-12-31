import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { makeQueryClient } from '@/api/queryClient';
import { prefetchKitchenCopy } from '@/api/server';
import { WithStaffCopy } from '@/app/WithStaffCopy';
import { KitchenShell } from '@/components/kitchen/shell/KitchenShell';

/**
 * Every /admin/kitchen-dashboard/ route shares one shell (the staff access check, the kitchen bar),
 * rendered once here so it stays mounted while the kitchen moves between pages. The kitchen's
 * copy is only read here, so it's built into these pages, not every page.
 */
export default async function KitchenDashboardLayout({ children }: { children: ReactNode }) {
  const queryClient = makeQueryClient();
  await prefetchKitchenCopy(queryClient);
  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <WithStaffCopy part="kitchen">
        <KitchenShell>{children}</KitchenShell>
      </WithStaffCopy>
    </HydrationBoundary>
  );
}
