'use client';

import { parseDayRange, type DayLimits, type DayRange } from '@/lib/dayRange';
import { useQueryParam } from './useQueryParam';

/**
 * The days in the address (?from=&to=), made valid for the page's limits: how a link opens a
 * page on the same days. Undefined without any.
 */
export function useAddressDays(today: string, limits?: DayLimits): DayRange | undefined {
  const from = useQueryParam('from');
  const to = useQueryParam('to');
  return from || to ? parseDayRange(from, to, today, limits) : undefined;
}
