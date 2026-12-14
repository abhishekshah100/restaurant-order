'use client';

import { useEffect, useState } from 'react';

/** How long a first tap stays armed. */
const ARMED_MS = 5000;

/**
 * Two taps for a step that can't be undone (archive, delete, apply, write off): the first arms
 * the button (its words change to "Tap again to …"), the second acts. Arming lapses after a few
 * seconds or when another button of the same screen is armed. `key` tells the buttons apart.
 */
export function useTwoTaps() {
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (armed === null) return;
    const timer = setTimeout(() => setArmed(null), ARMED_MS);
    return () => clearTimeout(timer);
  }, [armed]);
  return {
    isArmed: (key = '') => armed === key,
    tap: (act: () => void, key = '') => {
      if (armed === key) {
        setArmed(null);
        act();
      } else {
        setArmed(key);
      }
    },
  };
}
