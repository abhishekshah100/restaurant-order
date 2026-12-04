import type { ReactNode } from 'react';
import { GuestProviders } from '@/context/GuestProviders';

/**
 * The guest app's pages (/, menu, cart, checkout, orders, help…): the guest's session, cart and
 * the rest (GuestProviders). No branch's menu or offers are built in: the pages show a loader
 * until the guest's own outlet is read in the browser, so a reload never shows another outlet's
 * dishes. Staff pages (/admin) sit outside this group, so they never load guest data. The group
 * adds nothing to the URLs.
 */
export default function GuestLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <GuestProviders>{children}</GuestProviders>;
}
