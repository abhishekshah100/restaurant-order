'use client';

import { useRef } from 'react';
import { newEntryId } from '@/lib/inventory';

/**
 * One entry id per key (a supplier) until it's done: an order tried again for the same supplier
 * (a retry after a lost answer) is the same order, not a second one. `done` forgets it, so a
 * later order for them is a new one.
 */
export function useEntryIds() {
  const ids = useRef(new Map<string, string>());
  return {
    of(key: string): string {
      const known = ids.current.get(key);
      if (known) return known;
      const made = newEntryId();
      ids.current.set(key, made);
      return made;
    },
    done(key: string) {
      ids.current.delete(key);
    },
  };
}
