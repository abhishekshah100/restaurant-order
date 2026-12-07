'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { ContentMap } from '@/api/queries';

const StaffCopyContext = createContext<ContentMap['common'] | null>(null);

/**
 * The whole `common` copy for the staff screens below (admin, platform, developer setup).
 * Every page embeds `common` without the staff keys (api/staffCopy.ts); useContent('common')
 * reads this one instead wherever it's given.
 */
export function StaffCopyProvider({
  common,
  children,
}: {
  common: ContentMap['common'];
  children: ReactNode;
}) {
  return <StaffCopyContext.Provider value={common}>{children}</StaffCopyContext.Provider>;
}

/** The whole `common` copy, inside a staff layout; null on the guest pages. */
export const useStaffCopy = () => useContext(StaffCopyContext);
