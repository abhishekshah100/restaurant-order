'use client';

import { useCallback, useMemo } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { isBackendEnabled } from '@/api/backend';
import { useStations } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { hasFeature } from '@/lib/adminPlan';
import { MAIN_KITCHEN, type CategoryOf } from '@/lib/kitchenBoard';

/**
 * Where each dish is made and what its slips are called, for the kitchen pages and for printing
 * station tickets anywhere (the order pad, an order's detail). With Preparation stations (plan
 * feature `prepStations`, backend only) each item at the station it was sent to, and each
 * station's ticket name (KOT, BOT…); else a dish's menu category (one kitchen, KOT).
 */
export function useStationNames() {
  const { branch, region } = useAdminWorkspace();
  const { menu } = useBranchMenu(region);
  const stationsOn = isBackendEnabled() && hasFeature(branch, 'prepStations');
  const prep = useStations(branch.id, stationsOn).data;

  const dishOf = useCallback((slug: string) => menu?.getDish(slug), [menu]);
  const mainId = prep?.stations.find((s) => s.main)?.id;
  const categoryOf = useCallback<CategoryOf>(
    (item) =>
      stationsOn ? (item.station ?? mainId ?? MAIN_KITCHEN) : dishOf(item.dishSlug)?.categoryId,
    [dishOf, mainId, stationsOn],
  );
  // Each station's ticket name (KOT, BOT…), name and place in the branch's order.
  const prepStations = useMemo(
    () => (stationsOn ? (prep?.stations ?? []) : []),
    [prep, stationsOn],
  );
  const ticketName = useCallback(
    (id: string) =>
      prepStations.find((s) => s.id === id)?.ticket ??
      (id === MAIN_KITCHEN ? 'KOT' : `${id.charAt(0).toUpperCase()}OT`),
    [prepStations],
  );
  const prepNameOf = useCallback(
    (id: string) => prepStations.find((s) => s.id === id)?.name,
    [prepStations],
  );
  const stationOrder = useMemo(() => prepStations.map((s) => s.id), [prepStations]);

  return {
    menu,
    prep,
    dishOf,
    categoryOf,
    stationsOn,
    ticketName,
    /** A preparation station's name by id (undefined with one kitchen). */
    prepNameOf,
    /** Every preparation station's id, in the branch's order. */
    stationOrder,
    /** The menu (and the stations, with them) are read: slips can be made. */
    ready: menu !== undefined && (!stationsOn || prep !== undefined),
  };
}
