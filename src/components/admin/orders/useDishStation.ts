'use client';

import { useContent } from '@/api/hooks';
import type { OrderItem } from '@/types/order';
import { useStationNames } from '../../kitchen/useStationNames';

/**
 * "(Kitchen)", "(Bar)" after a dish on staff screens (orders, payments), with Preparation
 * stations, when the order's dishes go to more than one station; else nothing.
 */
export function useDishStation(
  items: readonly Pick<OrderItem, 'station'>[],
): (item: Pick<OrderItem, 'station'>) => string | undefined {
  const t = useContent('common');
  const { stationsOn, prep, prepNameOf } = useStationNames();
  const mainId = prep?.stations.find((s) => s.main)?.id ?? '';
  const several =
    stationsOn &&
    (prep?.stations.length ?? 0) > 1 &&
    new Set(items.map((item) => item.station ?? mainId)).size > 1;
  return (item) => {
    const name = several ? prepNameOf(item.station ?? mainId) : undefined;
    return name ? t('adminOrder.itemStation', { station: name }) : undefined;
  };
}
