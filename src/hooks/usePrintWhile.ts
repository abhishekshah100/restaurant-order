'use client';

import { useEffect, useEffectEvent } from 'react';

/**
 * Printing a sheet: while `active`, puts `className` on <html> (the page's print styles then
 * show only the sheet), opens the browser's print dialog once the sheet has rendered (after
 * `delayMs`), and calls `onDone` when the dialog closes. Leaving early (unmount, `active` off)
 * takes the class away and opens nothing.
 */
export function usePrintWhile(
  active: boolean,
  className: string,
  onDone: () => void,
  delayMs = 50,
): void {
  const finish = useEffectEvent(onDone);

  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    const done = () => {
      root.classList.remove(className);
      finish();
    };
    root.classList.add(className);
    window.addEventListener('afterprint', done, { once: true });
    const id = window.setTimeout(() => window.print(), delayMs);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('afterprint', done);
      root.classList.remove(className);
    };
  }, [active, className, delayMs]);
}
