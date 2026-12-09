'use client';

import { useCallback, useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '@/lib/storage';

/*
 * Whether the order pad prints the station tickets (KOT, BOT…) on this device as soon as an
 * order, a round or a change is sent: a counter with its own printer. Off by default (the
 * kitchen screens or a print desk print them); kept on the device.
 */

const listeners = new Set<() => void>();

function readOn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.padPrint) === 'on';
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Whether the pad prints tickets when it sends, on this device, and switching it. */
export function usePadPrint(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readOn, () => false);
  const set = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.padPrint, next ? 'on' : 'off');
    } catch {
      // Storage blocked: the setting lasts for this page only.
    }
    for (const listener of listeners) listener();
  }, []);
  return [on, set];
}
