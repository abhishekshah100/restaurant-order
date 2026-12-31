import { useEffect, useRef } from 'react';
import { useQueryParam } from '@/hooks/useQueryParam';
import { PASS_STATION, type StationFilter } from '@/lib/kitchenBoard';
import { useKitchenPrefs, type KitchenPrefs } from '../shell/useKitchenPrefs';
import { useKitchenTickets } from '../useKitchenTickets';

/** The station this screen shows (a menu category's or a preparation station), and picking another. */
export function useBoardStation(
  prefs: KitchenPrefs,
  updatePrefs: ReturnType<typeof useKitchenPrefs>[1],
  { stations, restricted }: Pick<ReturnType<typeof useKitchenTickets>, 'stations' | 'restricted'>,
) {
  // This screen's station is kept on the device (a station's own tablet), and can come in the
  // address: /admin/kitchen-dashboard/?station=tandoor.
  // Taken once: picking another station afterwards keeps it.
  const stationParam = useQueryParam('station');
  const stationTaken = useRef(false);
  useEffect(() => {
    if (!stationParam || stationTaken.current) return;
    stationTaken.current = true;
    updatePrefs({ station: stationParam });
  }, [stationParam, updatePrefs]);
  // A station gone since (from the menu, or removed) shows everything; someone given stations
  // (Settings › Staff) sees one of theirs instead, never everything or the pass.
  const station: StationFilter =
    prefs.station === PASS_STATION && !restricted
      ? PASS_STATION
      : (stations.find((c) => c.id === prefs.station)?.id ??
        (restricted ? (stations[0]?.id ?? 'all') : 'all'));
  const setStation = (next: StationFilter) => updatePrefs({ station: next });
  return { station, setStation };
}
