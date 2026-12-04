'use client';

import { createContext, useContext } from 'react';

/**
 * The id of the branch the guest is at: their session's branch. GuestSessionProvider sets it
 * once that branch's data is read; null until then (prerender and the first client render
 * included), and the guest pages show a loader meanwhile. Outside the guest pages (staff
 * sign-in: LoginBranch) null means the brand's default branch.
 */
export const ActiveBranchContext = createContext<string | null>(null);

export const useActiveBranchId = (): string | null => useContext(ActiveBranchContext);
