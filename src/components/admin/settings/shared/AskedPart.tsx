'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAskedParam } from '@/hooks/useAskedParam';
import { PART_PARAM } from '@/lib/findSettings';

/** An object, so that asking for the same part again counts as asked. */
type Asked = { id: string } | null;

const AskedPartContext = createContext<Asked>(null);

/** The part of the open settings page its address asked for (?at=), if any. */
export const useAskedPart = () => useContext(AskedPartContext);

/**
 * A settings page opened on one of its parts (Find a setting: ?at=service-charge): a part folded
 * away opens (SettingsFold), and the part comes into view with the focus on it.
 */
export function AskedPart({ children }: { children: ReactNode }) {
  const [asked, setAsked] = useState<Asked>(null);
  useAskedParam(PART_PARAM, (id) => setAsked({ id }));
  useEffect(() => {
    const part = asked && document.getElementById(asked.id);
    if (!part) return;
    part.scrollIntoView?.({ block: 'start' });
    part.focus({ preventScroll: true });
  }, [asked]);
  return <AskedPartContext.Provider value={asked}>{children}</AskedPartContext.Provider>;
}
