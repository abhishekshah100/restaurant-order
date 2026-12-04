'use client';

import type { ReactNode } from 'react';
import { useActiveBranchId } from '@/api/activeBranch';
import { useContent } from '@/api/hooks';
import { useBrandName, useBrandTitle } from '@/hooks/useBrandName';
import { ScanPrompt } from '@/components/start/ScanPrompt';
import { StartRedirect } from '@/components/start/StartRedirect';
import { LoadingScreen } from '@/components/status/OrderingGate';
import { CartProvider } from './CartContext';
import { CheckoutProvider } from './CheckoutContext';
import { DishCardProvider } from './DishCardContext';
import { FiltersProvider } from './FiltersContext';
import { GuestSessionProvider, useNoRestaurant } from './GuestSessionContext';
import { QuickAddProvider } from './QuickAddContext';
import { SearchProvider } from './SearchContext';
import { ServiceRequestProvider } from './ServiceRequestContext';

/**
 * What the guest pages share: the guest's session and branch, cart, checkout, menu filters and
 * search, waiter and bill requests. Only the guest pages (app/(guest)) mount it, so staff pages
 * never read the guest's menu or session.
 */
export function GuestProviders({ children }: { children: ReactNode }) {
  return (
    <GuestSessionProvider>
      <OutletGate>
        <CartProvider>
          <CheckoutProvider>
            <FiltersProvider>
              <SearchProvider>
                <ServiceRequestProvider>
                  <DishCardProvider>
                    <QuickAddProvider>
                      {children}
                      <BrandTitle />
                    </QuickAddProvider>
                  </DishCardProvider>
                </ServiceRequestProvider>
              </SearchProvider>
            </FiltersProvider>
          </CheckoutProvider>
        </CartProvider>
      </OutletGate>
      {/* Outside the gate: a guest without a session is sent on while the pages wait. */}
      <StartRedirect />
    </GuestSessionProvider>
  );
}

/**
 * The guest pages once the guest's outlet and its data are read (GuestSessionProvider); a loader
 * until then, so a page never shows another outlet's dishes or the mock data it was built with.
 * The providers sit inside too: the cart and the dish cards read the outlet's menu and offers.
 * With no restaurant to show (no session, link or earlier visit), the table's QR code is asked for.
 */
function OutletGate({ children }: { children: ReactNode }) {
  const t = useContent('common');
  const noRestaurant = useNoRestaurant();
  const outletId = useActiveBranchId();
  if (noRestaurant) return <ScanPrompt />;
  if (outletId === null) return <LoadingScreen label={t('globalLoader')} />;
  return children;
}

/** The tab's title carries the name of the guest's branch. */
function BrandTitle() {
  useBrandTitle(useBrandName());
  return null;
}
