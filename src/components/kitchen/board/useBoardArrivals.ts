import { useCallback } from 'react';
import {
  changeSlips,
  roundKey,
  slipsFor,
  type KitchenTicket,
  type StationFilter,
} from '@/lib/kitchenBoard';
import { playChime } from '../shell/kitchenSound';
import type { KitchenPrefs } from '../shell/useKitchenPrefs';
import { useKitchenTickets } from '../useKitchenTickets';
import { useSlipPrinter } from './useSlipPrinter';
import { useArrivals, useTicketActions, type TicketChange } from './useTicketActions';

/**
 * New, changed and cancelled tickets on this screen: a chime, and a slip where it prints them.
 * Gives back what the screen prints of a list of tickets.
 */
export function useBoardArrivals({
  tickets,
  station,
  prefs,
  printClaimed,
  setAnnouncement,
  kitchen: { stationsOn, categoryOf, stationOrder },
}: {
  tickets: KitchenTicket[] | undefined;
  station: StationFilter;
  prefs: Pick<KitchenPrefs, 'sound' | 'autoPrint'>;
  printClaimed: ReturnType<typeof useSlipPrinter>['printClaimed'];
  setAnnouncement: ReturnType<typeof useTicketActions>['setAnnouncement'];
  kitchen: Pick<ReturnType<typeof useKitchenTickets>, 'stationsOn' | 'categoryOf' | 'stationOrder'>;
}) {
  // What this screen prints of tickets: a station's own dishes on its screen; on All stations
  // or the Pass, one slip per station (KOT, BOT…); with one kitchen, the whole ticket.
  const slipsOf = useCallback(
    (list: readonly KitchenTicket[]) =>
      // A station's card on All stations prints its own slip, under the round's own key.
      list.flatMap((t) =>
        slipsFor(
          { ...t, key: roundKey(t) },
          t.station ?? station,
          stationsOn,
          categoryOf,
          stationOrder,
        ),
      ),
    [categoryOf, station, stationOrder, stationsOn],
  );
  // New tickets: a chime, and a printed ticket where this screen prints them.
  // A preparation station hears and prints only tickets with its dishes, and only those.
  const onArrive = useCallback(
    (arrived: KitchenTicket[]) => {
      const mine = slipsOf(arrived);
      if (mine.length === 0) return;
      if (prefs.sound) playChime('arrival');
      if (prefs.autoPrint) void printClaimed(mine);
    },
    [slipsOf, prefs.sound, prefs.autoPrint, printClaimed],
  );
  // A ticket changed or cancelled: the arrival chime, as it may be on the stove already, and a
  // CHANGED / CANCELLED slip where this screen prints. A station hears only of its own dishes.
  const onChange = useCallback(
    (changes: TicketChange[]) => {
      const touched = changes.map((change) => ({
        change,
        slips: changeSlips(change, station, stationsOn, categoryOf, stationOrder),
      }));
      const slips = touched.flatMap((c) => c.slips);
      if (slips.length > 0) {
        if (prefs.sound) playChime('arrival');
        if (prefs.autoPrint) void printClaimed(slips);
      }
      return touched.filter((c) => c.slips.length > 0).map((c) => c.change.ticket);
    },
    [categoryOf, prefs.autoPrint, prefs.sound, printClaimed, station, stationOrder, stationsOn],
  );
  useArrivals(tickets, setAnnouncement, onArrive, onChange);
  return slipsOf;
}
