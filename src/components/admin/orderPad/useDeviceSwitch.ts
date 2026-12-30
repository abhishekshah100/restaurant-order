'use client';

import { useCallback, useSyncExternalStore } from 'react';

/*
 * A switch of the order pad kept on this device ("on" or "off" in its storage), off to start
 * with, the same everywhere it shows.
 */

const listeners = new Set<() => void>();

/** Switches set while the device's storage is blocked: they last for this page only. */
const unsaved = new Map<string, boolean>();

function readOn(key: string): boolean {
  try {
    const saved = window.localStorage.getItem(key);
    if (saved !== null) return saved === 'on';
  } catch {
    // Storage blocked: as set on this page, below.
  }
  return unsaved.get(key) ?? false;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Whether the switch kept under `key` is on, and setting it. */
export function useDeviceSwitch(key: string): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    subscribe,
    () => readOn(key),
    () => false,
  );
  const set = useCallback(
    (next: boolean) => {
      try {
        window.localStorage.setItem(key, next ? 'on' : 'off');
        unsaved.delete(key);
      } catch {
        unsaved.set(key, next);
      }
      for (const listener of listeners) listener();
    },
    [key],
  );
  return [on, set];
}
