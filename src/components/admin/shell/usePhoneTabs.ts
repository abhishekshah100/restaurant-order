'use client';

import { useCallback } from 'react';
import { useAdminStaffId } from '@/hooks/useAdminSession';
import { useDeviceJSON } from '@/hooks/useDeviceJSON';
import { isOwner, OWNER_TABS, type AdminNavId } from '@/lib/adminNav';
import { isObject } from '@/lib/isObject';
import { STORAGE_KEYS } from '@/lib/storage';
import { useAdminWorkspace } from './AdminWorkspace';

/** By staff id: the pages each person put on the phone's bottom bar, on this device. */
type Chosen = Record<string, AdminNavId[]>;
const isChosen = (v: unknown): v is Chosen =>
  isObject(v) &&
  Object.values(v).every((ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'));
const NONE: Chosen = {};
const DEFAULT: readonly AdminNavId[] = [];

/**
 * The pages the signed-in staff member chose for their phone's bar (none chosen: an owner's
 * four, else empty, their role's first pages), and the setter (null: back to the default). Two people sharing a tablet keep their
 * own.
 */
export function usePhoneTabs(): [readonly AdminNavId[], (ids: AdminNavId[] | null) => void] {
  const who = useAdminStaffId() ?? '';
  const { can } = useAdminWorkspace();
  const [chosen, setChosen] = useDeviceJSON(STORAGE_KEYS.phoneTabs, isChosen, NONE);
  const set = useCallback(
    (ids: AdminNavId[] | null) => {
      const { [who]: _old, ...others } = chosen;
      setChosen(ids && ids.length > 0 ? { ...others, [who]: ids } : others);
    },
    [chosen, setChosen, who],
  );
  return [chosen[who] ?? (isOwner(can) ? OWNER_TABS : DEFAULT), set];
}
