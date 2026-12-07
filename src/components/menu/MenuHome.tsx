'use client';

import { startTransition, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { EmptyState, SearchLink, Tabs } from '@/components/ui';
import { BottomNav } from '@/components/layout/BottomNav';
import { CartBar } from '@/components/layout/CartBar';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { MenuShell } from '@/components/layout/Shells';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { OrderingBanner } from '@/components/status/OrderingBanner';
import { OfferBanner } from './OfferBanner';
import { CartPanel } from '@/components/cart/CartPanel';
import { useContent, useMenu } from '@/api/hooks';
import { CategorySidebar } from './CategorySidebar';
import { MenuFilterChips } from './FilterBars';
import { CategorySection, PicksSection } from './MenuSections';
import styles from './MenuViews.module.css';

/** Categories drawn at once (with the chef's picks); the rest follow as low-priority work. */
const FIRST_SECTIONS = 2;
/** The whole menu was drawn in this visit: coming back to it (Back from a dish) draws it at once. */
let drawnBefore = false;

/**
 * Whether every section is drawn. The first paint has the picks and the first categories; the
 * rest is drawn as a transition, which React splits into short pieces, so a phone doesn't freeze
 * drawing every dish at once. Everything is drawn at once when the guest comes back (the browser
 * puts them back where they were), opens the page on a section link (`/menu/#soups`) or touches
 * the screen or a key before the rest is in (a tab tap jumps to a section that must be there). A
 * link from another page in the app waits for the rest: the jump below runs once all is drawn.
 */
function useAllSections(): boolean {
  const [all, setAll] = useState(() => drawnBefore || window.location.hash.length > 1);
  useEffect(() => {
    if (all) {
      drawnBefore = true;
      return;
    }
    startTransition(() => setAll(true));
    const now = () => flushSync(() => setAll(true));
    document.addEventListener('pointerdown', now, true);
    document.addEventListener('keydown', now, true);
    return () => {
      document.removeEventListener('pointerdown', now, true);
      document.removeEventListener('keydown', now, true);
    };
  }, [all]);
  return all;
}

/**
 * Menu home (02 · w02): chef's picks, then every category with all its dishes, so guests scroll
 * the whole menu without opening each category; the tabs and sidebar jump to a section. A link
 * to a section (`/menu/#soups`) lands on it once the menu is drawn. A simple menu (one category)
 * reads as one list: no category tab or heading. No menu yet (a new branch): a note instead.
 */
export function MenuHome() {
  const { categories } = useMenu();
  const t = useContent('menu');
  const simple = categories.length === 1;
  const tabs = useMemo(
    () => [
      { id: 'recommended', label: t('sort.recommended'), href: '#picks' },
      ...(categories.length > 1
        ? categories.map((c) => ({
            id: c.id,
            label: c.name,
            href: `#${c.id}`,
          }))
        : []),
    ],
    [categories, t],
  );

  const allSections = useAllSections();
  // The section a link asked for (`#soups`), once its dishes are on the page.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (allSections && id && categories.some((c) => c.id === id)) {
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
    }
  }, [categories, allSections]);
  const [first, ...more] = categories;
  const rest = allSections ? more : more.slice(0, FIRST_SECTIONS - 1);
  return (
    <>
      <SiteHeader />
      <MobileHeader variant="restaurant" />
      <OrderingBanner />
      <OfferBanner />
      <div className={`${styles.top} hide-desktop`}>
        <SearchLink />
        <MenuFilterChips />
      </div>
      <Tabs
        className={`${styles.tabs} hide-desktop`}
        label={t('nav.menuSections')}
        value="recommended"
        items={tabs}
      />
      <MenuShell
        sidebar={<CategorySidebar active="recommended" showAllergyNote />}
        cart={<CartPanel />}
      >
        <h1 className="visually-hidden">{t('nav.menu')}</h1>
        {first ? (
          <>
            <PicksSection />
            <CategorySection category={first} hideTitle={simple} />
            {rest.map((category) => (
              <CategorySection key={category.id} category={category} divider />
            ))}
          </>
        ) : (
          // A new branch before its menu is in (no categories yet): say so, don't break.
          <EmptyState icon="menu" title={t('emptyMenu.title')}>
            {t('emptyMenu.body')}
          </EmptyState>
        )}
      </MenuShell>
      <CartBar />
      <BottomNav />
    </>
  );
}
