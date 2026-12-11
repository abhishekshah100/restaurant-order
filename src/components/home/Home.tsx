'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { StartView } from '@/components/start/StartView';
import { OrderingGate } from '@/components/status/OrderingGate';
import { useGuestSession, useVisit } from '@/context/GuestSessionContext';
import { Welcome } from './Welcome';

/**
 * `/`: where a guest lands. A table's QR code and a takeaway or delivery link go straight on to
 * the menu once the server has the visit (the menu's header shows the table or the way of
 * ordering, with Change; delivery's area is picked in the cart) — the welcome screen was one
 * tap more for nothing (audit Phase 3b for takeaway and delivery).
 * Closed, paused or offline swaps in the restaurant-state screen; arriving without a QR code
 * shows the start screen, which stays up once shown, until the guest moves on, so it doesn't
 * flash the welcome.
 */
export function Home() {
  const { needsStart } = useVisit();
  const [choosing, setChoosing] = useState(false);
  // Remembered during render (not in an effect), so the welcome never flashes in between.
  if (needsStart && !choosing) setChoosing(true);
  if (needsStart || choosing) return <StartView />;
  return (
    <OrderingGate>
      <ToMenu />
    </OrderingGate>
  );
}

/**
 * Ordering open: on to the menu as soon as the server has the visit (a table's, once the table
 * is confirmed: the scanned link is read, and its session opened, after the page first draws,
 * so leaving earlier would lose it). Until then, the welcome, still loading.
 */
function ToMenu() {
  const router = useRouter();
  const session = useGuestSession();
  const confirmed = session != null && (session.mode !== 'dineIn' || session.table != null);
  useEffect(() => {
    if (confirmed) router.replace('/menu/');
  }, [confirmed, router]);
  return confirmed ? <LoadingSignal /> : <Welcome />;
}
