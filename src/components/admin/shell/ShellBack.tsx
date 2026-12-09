'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/** Where the top bar's back arrow goes, and that page's name ("All tables", "Table 5"). */
export interface ShellBackLink {
  href: string;
  label: string;
}

const ShellBackContext = createContext<{
  back: ShellBackLink | null;
  setBack: (back: ShellBackLink | null) => void;
}>({ back: null, setBack: () => undefined });

/** The admin frame's back arrow: set by the page open, drawn by the top bar. */
export function ShellBackProvider({ children }: { children: ReactNode }) {
  const [back, setBack] = useState<ShellBackLink | null>(null);
  const value = useMemo(() => ({ back, setBack }), [back]);
  return <ShellBackContext.Provider value={value}>{children}</ShellBackContext.Provider>;
}

/** The back arrow the open page asked for; none on a top-level page. */
export const useShellBackLink = () => useContext(ShellBackContext).back;

/**
 * A page below a section (a table, a history, a settings page) puts its way back in the top
 * bar's arrow instead of a row of its own: before the title from 1024px, in place of the brand
 * mark below. Draws nothing itself; the arrow goes when the page does.
 */
export function ShellBack({ href, label }: ShellBackLink) {
  const { setBack } = useContext(ShellBackContext);
  useEffect(() => {
    setBack({ href, label });
    return () => setBack(null);
  }, [href, label, setBack]);
  return null;
}
