'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { useBranch, useContent } from '@/api/hooks';
import {
  applyPreview,
  isStatusPreview,
  parseStatusPreview,
  statusTone,
  type OrderingAvailability,
  type StatusPreview,
} from '@/lib/restaurantStatus';
import { STORAGE_KEYS, readJSON, removeKey, writeJSON } from '@/lib/storage';
import { useVisit } from '@/context/GuestSessionContext';
import { statusFor } from '@/lib/branchHours';
import { recheckOnline, useOnlineStatus } from './useOnlineStatus';
import { useQueryParam } from './useQueryParam';
import { isBackendEnabled } from '@/api/backend';

/**
 * Preview of the restaurant states for demos and tests: `?status=closed|paused|offline`
 * on any page is remembered for the tab (sessionStorage), so it persists while browsing.
 * `?status=open` clears it. The demo build only: a live site ignores it, so nobody can make a
 * restaurant look closed with a link.
 */
const PREVIEWS = !isBackendEnabled();

const listeners = new Set<() => void>();
let saved: StatusPreview | null | undefined;

function getSaved(): StatusPreview | null {
  if (saved === undefined) saved = readJSON(STORAGE_KEYS.statusPreview, isStatusPreview, 'session');
  return saved;
}

function setSaved(next: StatusPreview | null) {
  saved = next === 'open' ? null : next;
  if (saved) writeJSON(STORAGE_KEYS.statusPreview, saved, 'session');
  else removeKey(STORAGE_KEYS.statusPreview, 'session');
  listeners.forEach((l) => l());
}

const noPreview = (): null => null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The active preview, or null. Always null during prerender and hydration. */
function useStatusPreview(): StatusPreview | null {
  const param = useQueryParam('status');
  const fromUrl = PREVIEWS ? parseStatusPreview(param) : null;
  const stored = useSyncExternalStore(subscribe, PREVIEWS ? getSaved : noPreview, noPreview);
  useEffect(() => {
    if (fromUrl) setSaved(fromUrl);
  }, [fromUrl]);
  return fromUrl ?? stored;
}

export interface OrderingAvailabilityResult extends OrderingAvailability {
  /** The restaurant's package is the QR menu only: guests browse, staff take the order. */
  menuOnly: boolean;
  /** Paused by the platform (with menuOnly): no ordering for now, from guests or staff. */
  suspended: boolean;
  /** "Try again" on the offline screen: re-checks the connection (and ends an offline preview). */
  retry: () => void;
}

/**
 * Whether the guest can add dishes and place an order right now: the restaurant
 * status (GET /branches, the guest's branch) combined with
 * navigator.onLine. Matches the prerendered HTML until hydration has finished.
 */
export function useOrderingAvailability(): OrderingAvailabilityResult {
  // The guest's way of ordering: takeaway and delivery can keep hours of their own.
  const branch = useBranch();
  const { status } = statusFor(branch, useVisit().mode);
  const menuOnly = branch.menuOnly === true;
  const suspended = branch.suspended === true;
  const preview = useStatusPreview();
  const online = useOnlineStatus();

  const retry = useCallback(() => {
    if (preview === 'offline') {
      setSaved(null);
      const url = new URL(window.location.href);
      if (url.searchParams.has('status')) {
        url.searchParams.delete('status');
        window.history.replaceState(window.history.state, '', url);
      }
    }
    recheckOnline();
  }, [preview]);

  return useMemo(() => {
    const live = applyPreview(preview, { status, online });
    // The QR menu only: nothing goes into a cart (the menu still shows everything).
    return menuOnly
      ? { ...live, canAdd: false, canCheckout: false, menuOnly, suspended, retry }
      : { ...live, menuOnly, suspended, retry };
  }, [preview, status, online, retry, menuOnly, suspended]);
}

/** The header subline ("Open now", "Closed now", "Ordering paused") and its colour. */
export function useStatusLine(): { text: string; tone: 'error' | 'warn' | null } {
  const { status } = useOrderingAvailability();
  const t = useContent('status');
  const text = status === 'open' ? t('line.openNow') : t(`line.${status}`);
  return { text, tone: statusTone(status) };
}
