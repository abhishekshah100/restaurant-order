'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { writeJSON } from '@/lib/storage';

/*
 * A value kept as JSON on this device (localStorage), shared by every screen reading the same
 * key: one changes it, all follow (other tabs too).
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * The value under `key` (`fallback` when absent or not valid), and a setter. Pass `isValid` and
 * `fallback` defined once outside the component.
 */
export function useDeviceJSON<T>(
  key: string,
  isValid: (value: unknown) => value is T,
  fallback: T,
): [T, (next: T) => void] {
  // The raw text is the snapshot: a string stays equal while nothing changes.
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(key),
    () => null,
  );
  // Parsed once per change of the text (`isValid` and `fallback`: module constants).
  const value = useMemo(() => {
    if (raw === null) return fallback;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isValid(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }, [raw, isValid, fallback]);
  const set = useCallback(
    (next: T) => {
      writeJSON(key, next);
      for (const listener of listeners) listener();
    },
    [key],
  );
  return [value, set];
}
