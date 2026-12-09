'use client';

import { useMemo } from 'react';
import { useBranchOrders } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { kitchenTickets } from '@/lib/kitchenBoard';
import { withOutbox } from '@/lib/kitchenOutbox';
import { prepMinutes } from '@/lib/prepTime';
import { useKitchenOutbox } from './useKitchenOutbox';
import { useStationNames } from './useStationNames';

/**
 * Today's tickets for the kitchen pages: every round of the branch's orders (GET
 * /admin/branches/:branchId/orders, polled every 15 s, the same read as the Orders page), with
 * the branch's menu, and this screen's taps not sent yet (useKitchenOutbox) made on them. No
 * kitchen data of its own: guests' and waiters' orders are the tickets.
 *
 * The board's stations: the menu's categories (a view filter), or with Preparation stations
 * (plan feature `prepStations`, backend only) the branch's own, each item at the station it was
 * sent to (`stationsOn`: each station then steps its own part). Someone given stations in
 * Settings › Staff (`branch.stations`) can pick only those (`restricted`).
 */
export function useKitchenTickets() {
  const { branch, region } = useAdminWorkspace();
  const orders = useBranchOrders(branch.id);
  const names = useStationNames();
  const { menu, prep, dishOf, stationsOn } = names;
  const outbox = useKitchenOutbox();
  const served = orders.data?.orders;
  // The server's orders with the kitchen's taps still on their way (they show at once).
  const data = useMemo(
    () => (served ? withOutbox(served, outbox, branch.id) : undefined),
    [branch.id, outbox, served],
  );

  // A round is due when its slowest dish is done (the menu's prep times).
  const tickets = useMemo(
    () =>
      data
        ? kitchenTickets(data, region, (slug) => prepMinutes(dishOf(slug)?.prepTime))
        : undefined,
    [data, region, dishOf],
  );
  const categories = useMemo(() => menu?.categories ?? [], [menu]);
  // The stations this staff member works (none: every one).
  const own = stationsOn ? branch.stations : undefined;
  // What a screen can pick as its station.
  const stations: readonly BoardStation[] = useMemo(
    () =>
      stationsOn
        ? (prep?.stations ?? []).filter((s) => own === undefined || own.includes(s.id))
        : categories,
    [categories, own, prep, stationsOn],
  );

  return {
    tickets,
    categories,
    ticketName: names.ticketName,
    /** A preparation station's name by id (undefined with one kitchen). */
    prepNameOf: names.prepNameOf,
    /** Every preparation station's id, in the branch's order. */
    stationOrder: names.stationOrder,
    stations,
    stationsOn,
    /** Given stations in Settings › Staff: only those, never every station or the pass. */
    restricted: own !== undefined,
    categoryOf: names.categoryOf,
    dishOf,
    isError: orders.isError && !data,
    /** The last read failed (the tickets shown are from `updatedAt`). */
    failing: orders.isError,
    /** When the tickets were last read (ms since epoch); 0 before the first. */
    updatedAt: orders.dataUpdatedAt,
    isFetching: orders.isFetching,
    refetch: orders.refetch,
  };
}

/** A station a kitchen screen can show: a menu category, or a preparation station. */
export interface BoardStation {
  id: string;
  name: string;
  shortName?: string;
}
