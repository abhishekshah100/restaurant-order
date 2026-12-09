'use client';

import { isBackendEnabled } from '@/api/backend';
import type { StationsResponse } from '@/api/contracts';
import { useStations } from '@/api/hooks';
import { hasFeature } from '@/lib/adminPlan';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * The branch's preparation stations for the menu's editors: only with the package's
 * `prepStations`, the server, and more than the main kitchen (else nothing to pick, so
 * undefined and no picker shows). `mainId` is where everything not sent elsewhere goes.
 */
export function useMenuStations(): (StationsResponse & { mainId: string }) | undefined {
  const { branch } = useAdminWorkspace();
  const on = isBackendEnabled() && hasFeature(branch, 'prepStations');
  const view = useStations(branch.id, on).data;
  if (!on || !view || view.stations.length < 2) return undefined;
  return { ...view, mainId: view.stations.find((s) => s.main)?.id ?? 'kitchen' };
}
