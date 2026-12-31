'use client';

import { useSuspenseQuery } from '@tanstack/react-query';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { contentQuery, type ContentMap } from '@/api/queries';
import { joinCopy, type StaffCopy } from '@/api/staffCopy';

const StaffCopyContext = createContext<ContentMap['common'] | null>(null);

/**
 * Adds one part's staff words (api/staffCopy › STAFF_COPY) to those given above it: the staff
 * layouts and pages each carry their own. Every page embeds `common` without the staff keys;
 * useContent('common') reads this one instead wherever it's given.
 */
export function StaffCopyProvider({ copy, children }: { copy: StaffCopy; children: ReactNode }) {
  const guest = useSuspenseQuery(contentQuery('common')).data;
  const above = useContext(StaffCopyContext) ?? guest;
  const all = useMemo(() => joinCopy(above, copy), [above, copy]);
  return <StaffCopyContext.Provider value={all}>{children}</StaffCopyContext.Provider>;
}

/** `common` with the staff words given so far, inside a staff layout; null on the guest pages. */
export const useStaffCopy = () => useContext(StaffCopyContext);
