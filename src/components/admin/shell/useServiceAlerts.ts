'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useContent } from '@/api/hooks';
import { useToast } from '@/context/ToastContext';
import { useAdminName, useAdminStaffId } from '@/hooks/useAdminSession';
import { ADMIN_LINKS, tablePath } from '@/lib/adminNav';
import { sectionsFor } from '@/lib/adminTables';
import { SERVICE_ALERT_MS } from '@/lib/constants';
import { STORAGE_KEYS } from '@/lib/storage';
import type { ServiceSummaryResponse } from '@/api/contracts';
import { playChime } from '../../kitchen/shell/kitchenSound';
import { useSoundUnlock } from '../../kitchen/shell/useSoundUnlock';

/*
 * Alerts for the floor staff on this device: when food is ready to serve, a guest calls a waiter
 * or asks for the bill, or the kitchen sends a message, a chime plays, the phone vibrates (where
 * the browser can: Android, not iPhone) and a toast says what it is, with Open (the table, the
 * order list or Requests) and long enough to read. On by default; staff turn it off from the bar
 * (kept on the device).
 */

const listeners = new Set<() => void>();

function readOn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.staffAlerts) !== 'off';
  } catch {
    return true;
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

/** Whether alerts are on for this device, and switching them. */
export function useAlertsSetting(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribe, readOn, () => true);
  const set = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.staffAlerts, next ? 'on' : 'off');
    } catch {
      // Storage blocked: the setting lasts for this page only.
    }
    for (const listener of listeners) listener();
  }, []);
  return [on, set];
}

/** A short pattern: two pulses, felt but not alarming. */
const VIBRATION = [180, 90, 180];

/**
 * Watches the floor (the service board) and alerts for what's new since the last read: ready
 * rounds, waiter calls, bill requests and kitchen messages. What's there when the page opens
 * isn't new. A waiter with a section is alerted for their tables, tables nobody covers, pickup
 * and delivery, not for other waiters' tables. Returns whether sound still needs a tap on the
 * page (browsers ask for one).
 */
export function useServiceAlerts(
  service: ServiceSummaryResponse | undefined,
  on: boolean,
): boolean {
  const t = useContent('common');
  const { showToast } = useToast();
  const router = useRouter();
  const seen = useRef<Set<string> | null>(null);
  const needsTap = useSoundUnlock(on);
  const staffId = useAdminStaffId();
  const staffName = useAdminName();

  useEffect(() => {
    if (!service) return;
    const { others } = sectionsFor(service.sections, { id: staffId, name: staffName });
    const theirs = (table: number | undefined) => table !== undefined && others.has(table);
    // Each alert's words and the page that deals with it.
    const now = new Map<string, { text: string; href: string }>();
    for (const order of service.orders) {
      if (theirs(order.table)) continue;
      for (const r of order.readyRounds) {
        // One station's part ("Table 5 · Bar ready"), or the whole round.
        now.set(`ready:${order.id}:${r.round}${r.station ? `:${r.station.id}` : ''}`, {
          href: order.table !== undefined ? tablePath(order.table) : ADMIN_LINKS.readyOrders,
          text: r.station
            ? order.table !== undefined
              ? t('adminShell.alerts.readyTableStation', {
                  table: order.table,
                  station: r.station.name,
                })
              : t('adminShell.alerts.readyOrderStation', {
                  order: order.id,
                  station: r.station.name,
                })
            : order.table !== undefined
              ? t('adminShell.alerts.readyTable', { table: order.table, round: r.round })
              : t('adminShell.alerts.readyOrder', { order: order.id }),
        });
      }
    }
    for (const r of service.requests) {
      if (theirs(r.table)) continue;
      now.set(`req:${r.id}`, {
        href: r.kind === 'kitchen' ? ADMIN_LINKS.requests : tablePath(r.table),
        text:
          r.kind === 'kitchen'
            ? t('adminShell.alerts.kitchen', { order: r.orderId })
            : t(`adminShell.alerts.${r.kind}`, { table: r.table }),
      });
    }
    const before = seen.current;
    seen.current = new Set(now.keys());
    if (!before || !on) return;
    const fresh = [...now].filter(([key]) => !before.has(key)).map(([, alert]) => alert);
    const [first] = fresh;
    if (!first) return;
    playChime('service');
    navigator.vibrate?.(VIBRATION);
    showToast(
      fresh.length === 1
        ? first.text
        : t('adminShell.alerts.many', { first: first.text, count: fresh.length - 1 }),
      {
        tone: 'info',
        icon: 'bell',
        duration: SERVICE_ALERT_MS,
        actionLabel: t('adminShell.alerts.open'),
        // The first one's page (several: the toast names the first).
        onAction: () => router.push(first.href),
      },
    );
  }, [service, on, t, showToast, staffId, staffName, router]);

  return needsTap;
}
