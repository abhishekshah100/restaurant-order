import { useContent } from '@/api/hooks';
import { clockTime } from '@/lib/salesReport';

/**
 * What a report's figures are compared with, in words, for so many days: `previous` in a line
 * ("the previous 7 days"), `justBefore` beside the days. With `upTo` (the days asked for still
 * run) both say when it stops: "the previous day, up to 2:00 PM".
 */
export function useSpanBefore() {
  const t = useContent('common');
  const words = (key: 'previous' | 'justBefore') => (days: number, upTo?: string) =>
    upTo
      ? t.plural(`adminSales.periods.${key}UpTo`, days, { time: clockTime(upTo) })
      : t.plural(`adminSales.periods.${key}`, days);
  return { previous: words('previous'), justBefore: words('justBefore') };
}
