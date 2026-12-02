'use client';

import type { CashSessionSummary } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

type Used = Pick<CashSessionSummary, 'openedAt' | 'closedAt'>;

/**
 * A drawer named by when it was used, not by its running number (a branch has one drawer;
 * "Drawer #12" read like twelve drawers). The number stays as a small reference ("Ref 12") on
 * the details and the printed report.
 * - `date`: "2 Dec 2026", the day it opened;
 * - `hours`: "9:05 AM – 10:10 PM" (with the date when it closed another day; "still open");
 * - `when`: "2 Dec 2026, 9:05 AM", in titles and messages.
 */
export function useDrawerName() {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const hours = (s: Used) => {
    const to = !s.closedAt
      ? t('adminCash.name.stillOpen')
      : clock.isSameDay(s.openedAt, s.closedAt)
        ? clock.time(s.closedAt)
        : clock.dateTime(s.closedAt);
    return `${clock.time(s.openedAt)} – ${to}`;
  };
  return {
    date: (s: Used) => clock.date(s.openedAt),
    hours,
    when: (s: Used) => clock.dateTime(s.openedAt),
  };
}
