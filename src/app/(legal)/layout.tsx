import { HydrationBoundary, dehydrate } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { makeQueryClient } from '@/api/queryClient';
import { prefetchLegalCopy } from '@/api/server';

/**
 * /privacy/ and /terms/: outside the guest pages' group, so they open for anyone (no visit, no
 * outlet to wait for). Their words are only read here, so they're built into these pages alone.
 */
export default async function LegalLayout({ children }: { children: ReactNode }) {
  const queryClient = makeQueryClient();
  await prefetchLegalCopy(queryClient);
  return <HydrationBoundary state={dehydrate(queryClient)}>{children}</HydrationBoundary>;
}
