'use client';

import type { DehydratedState } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';
import { QueryProvider } from '@/api/QueryProvider';
import { GlobalLoader } from '@/components/layout/GlobalLoader';
import { startErrorTracking } from '@/lib/errorTracking';
import { ToastProvider } from './ToastContext';

/**
 * What every page shares, staff and guest alike: the data cache, toasts and the loader shown
 * while the app waits on the server (GlobalLoader). The guest pages add
 * their own providers (GuestProviders, in app/(guest)/layout.tsx). Error tracking starts here,
 * once the page is idle (lib/errorTracking.ts).
 */
export function AppProviders({
  state,
  children,
}: {
  /** Data fetched at build time by the root layout. */
  state: DehydratedState;
  children: ReactNode;
}) {
  useEffect(startErrorTracking, []);
  return (
    <QueryProvider state={state}>
      <ToastProvider>
        {children}
        <GlobalLoader />
      </ToastProvider>
    </QueryProvider>
  );
}
