'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useHydrated } from '@/hooks/useHydrated';
import { useScrollLock } from '@/hooks/useScrollLock';

/** Open overlays, the last on top: Esc closes only that one (a dialog opened from a dialog). */
const openOverlays: symbol[] = [];

/**
 * Shared modal-overlay behaviour (Dialog, Lightbox): focus trapped in `ref` and restored on
 * close, body scroll locked and Esc to close while open.
 *
 * Returns `visible` (open and hydrated: render the portal) and a stable `close` that always
 * calls the latest `onClose`, safe to use from timers.
 */
export function useOverlay(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  onClose: () => void,
): { visible: boolean; close: () => void } {
  const hydrated = useHydrated();
  const onCloseRef = useRef(onClose);
  const visible = open && hydrated;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const close = useCallback(() => onCloseRef.current(), []);

  useFocusTrap(ref, visible);
  useScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const id = Symbol('overlay');
    openOverlays.push(id);
    const onKeyDown = (event: KeyboardEvent) => {
      // A dropdown inside that closed on this Esc has handled it (preventDefault).
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (openOverlays[openOverlays.length - 1] !== id) return;
      event.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openOverlays.splice(openOverlays.indexOf(id), 1);
    };
  }, [open, close]);

  return { visible, close };
}
