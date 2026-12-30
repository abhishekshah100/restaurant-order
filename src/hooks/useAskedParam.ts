'use client';

import { useEffect, useState } from 'react';
import { useQueryParam } from './useQueryParam';

/**
 * Something the address asks a page to open once (?booking=R1004, from the search box): `onAsk`
 * gets it, then it leaves the address, so going back or reloading doesn't open it again and the
 * same one can be asked for twice.
 */
export function useAskedParam(name: string, onAsk: (value: string) => void) {
  const value = useQueryParam(name);
  const [seen, setSeen] = useState<string | null>(null);
  // While rendering: the page never shows without it first.
  if (value !== seen) {
    setSeen(value);
    if (value) onAsk(value);
  }
  useEffect(() => {
    if (value === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(name);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  }, [name, value]);
}
