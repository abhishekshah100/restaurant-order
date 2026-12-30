'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useContent } from '@/api/hooks';
import { useToast } from '@/context/ToastContext';
import { useAdminName, useAdminStaffId } from '@/hooks/useAdminSession';
import { ADMIN_LINKS, orderPath, tablePath } from '@/lib/adminNav';
import { sectionsFor } from '@/lib/adminTables';
import { SERVICE_ALERT_MS } from '@/lib/constants';
import { STORAGE_KEYS } from '@/lib/storage';
import type { ServiceSummaryResponse } from '@/api/contracts';
import type { AdminNewRound } from '@/types/admin';
import { playChime } from '../../kitchen/shell/kitchenSound';
import { useSoundUnlock } from '../../kitchen/shell/useSoundUnlock';

/*
 * Alerts for the floor staff on this device: when a guest orders, food is ready to serve, a guest
 * calls a waiter or asks for the bill, or the kitchen sends a message, a chime plays, the phone
 * vibrates (where the browser can: Android, not iPhone) and a toast says what it is, with Open
 * (the table, the order, the order list or Requests) and long enough to read. An order nobody has
 * started rings once more. On by default; staff turn it off from the bar (kept on the device).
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

/** A guest's order nobody has started rings once more this long after it should have been. */
const NOT_STARTED_MS = 5 * 60_000;

/**
 * The server shares one reading of the floor between screens for up to 5 seconds (API ADR-074).
 * Read again sooner than that, a late order could still come from just before it was.
 */
const SHARED_MS = 5_000;

/** When a guest's round is late to be started (ms); never once the kitchen has it on paper. */
const lateAt = (r: AdminNewRound) =>
  r.printed ? Infinity : Date.parse(r.startAt) + NOT_STARTED_MS;

/** The alerts that ring once only, even after the kitchen puts a round it started back. */
const ONCE = /^(new|late):/;

/**
 * Watches the floor (the service board) and alerts for what's new since the last read: what
 * guests ordered, ready rounds, waiter calls, bill requests and kitchen messages. What's there
 * when the page opens isn't new. A waiter with a section is alerted for their tables, tables
 * nobody covers, pickup and delivery, not for other waiters' tables. `read` reads the floor again:
 * an order still not started is looked at once more when it's late, by the server's clock.
 * Returns whether sound still needs a tap on the page (browsers ask for one).
 */
export function useServiceAlerts(
  service: ServiceSummaryResponse | undefined,
  on: boolean,
  read: () => unknown,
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
    for (const r of service.newRounds ?? []) {
      if (theirs(r.table)) continue;
      const late = Date.parse(service.generatedAt) >= lateAt(r);
      now.set(`${late ? 'late' : 'new'}:${r.id}:${r.round}`, {
        href: r.table !== undefined ? tablePath(r.table) : orderPath(r.id),
        text:
          r.table !== undefined
            ? t(
                `adminShell.alerts.${late ? 'lateTable' : r.round > 1 ? 'moreTable' : 'newTable'}`,
                { table: r.table },
              )
            : t(
                `adminShell.alerts.${late ? 'lateOrder' : r.mode === 'delivery' ? 'newDelivery' : 'newTakeaway'}`,
                { order: r.id },
              ),
      });
    }
    const before = seen.current;
    const rung = [...(before ?? [])].filter((key) => ONCE.test(key));
    seen.current = new Set([...now.keys(), ...rung]);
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

  // Once the next order is late the floor is read again (it may have been started meanwhile), also
  // where nothing else reads it: a page behind another one.
  useEffect(() => {
    if (!service) return;
    const from = Date.parse(service.generatedAt);
    const next = Math.min(...(service.newRounds ?? []).map(lateAt).filter((at) => at > from));
    if (next === Infinity) return;
    const id = window.setTimeout(read, next - from + SHARED_MS);
    return () => window.clearTimeout(id);
  }, [service, read]);

  return needsTap;
}
