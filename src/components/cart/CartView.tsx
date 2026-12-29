'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { useBranch, useContent, useRegion } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Icon, Skeleton } from '@/components/ui';
import { MobileHeader } from '@/components/layout/MobileHeader';
import { Columns } from '@/components/layout/Shells';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { OrderingBanner } from '@/components/status/OrderingBanner';
import { Breadcrumbs } from '@/components/menu/Breadcrumbs';
import { useCheckout } from '@/context/CheckoutContext';
import { useCart } from '@/hooks/useCart';
import { useCartAction } from '@/hooks/useCartAction';
import { useOrderBill } from '@/hooks/useFulfilment';
import { useCartDiscounts, useCartRows } from '@/hooks/useOffers';
import { useAfterConfirmed } from '@/hooks/usePlaceOrder';
import { useOpenTab } from '@/hooks/useRunningOrder';
import { cx } from '@/lib/cx';
import { etaMinutes } from '@/lib/fulfilment';
import { CartLineItem } from './CartLineItem';
import { CartModeBanner } from './CartModeBanner';
import { DeliveryCard } from './DeliveryCard';
import { MinimumOrderNotice } from './MinimumOrderNotice';
import { EmptyCart } from './EmptyCart';
import { CartSuggestions } from './CartSuggestions';
import { KitchenNote } from './KitchenNote';
import { PriceSummary } from './PriceSummary';
import { PromoCard } from './PromoCard';
import styles from './CartView.module.css';
import { usePrepTime } from '@/hooks/useBranchTimes';

// Downloaded the first time a payment is asked for.
const OrderPaymentDialog = dynamic(
  () => import('./OrderPaymentDialog').then((m) => m.OrderPaymentDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/** Cart (08 · w08) and empty cart (s06 · ws06); takeaway and delivery add their ETA, area, fee and minimum. */
export function CartView() {
  const { lines, kitchenNote, setKitchenNote, hydrated } = useCart();
  const rows = useCartRows();
  const discounts = useCartDiscounts().rows;
  const { bill, mode, quote } = useOrderBill();
  const { action, payment } = useCartAction();
  const t = useContent('cart');
  const branch = useBranch();
  const prepTime = usePrepTime();
  const { money } = useRegion();
  const router = useRouter();
  const { remembered, submitDetails, forgetMe } = useCheckout();
  const { straightToKitchen, next, placing } = useAfterConfirmed();
  const sending = useRef(false);
  // Until the table's open bill is read the cart might belong on it as a round: wait for it.
  const tabKnown = useOpenTab() !== undefined;
  // A remembered guest at a pay-at-the-end table: straight to the kitchen (lib/guestPass).
  const quickSend = action.kind === 'checkout' && remembered !== null && straightToKitchen;
  const sendNow = async () => {
    if (!remembered || sending.current) return;
    sending.current = true;
    const result = await submitDetails(remembered.name, remembered.phone);
    sending.current = false;
    if (result.status === 'verified') next(remembered.name);
    else if (result.status === 'sent') router.push('/checkout/verify/');
    else router.push('/checkout/details/');
  };
  const eta =
    mode === 'dineIn'
      ? {
          now: t('page.eta', { time: prepTime }),
          after: t('page.etaAfterOrder', { time: prepTime }),
        }
      : {
          now: t(`page.etaMode.${mode}`, { minutes: etaMinutes(branch, mode, quote) }),
          after: t(`page.etaModeAfterOrder.${mode}`, { minutes: etaMinutes(branch, mode, quote) }),
        };

  // The empty state brings its own h1 ("Your cart is empty"), so the top bar title steps down.
  const renderHeader = (empty = false) => (
    <>
      <SiteHeader />
      <MobileHeader
        variant="topbar"
        title={t('meta.title')}
        titleAs={empty ? 'p' : undefined}
        backHref="/menu/"
        backLabel={t('header.backLabel')}
      />
      <OrderingBanner />
    </>
  );

  if (!hydrated) {
    return (
      <>
        {renderHeader()}
        <main
          id="main"
          className={styles.loading}
          aria-busy="true"
          aria-label={t('header.loading')}
        >
          <Skeleton shape="block" height={64} />
          <Skeleton shape="block" height={88} />
          <Skeleton shape="block" height={88} />
        </main>
      </>
    );
  }

  if (lines.length === 0) {
    return (
      <>
        {renderHeader(true)}
        <main id="main">
          {/* Editing an order down to nothing: the way back stays in reach. */}
          {action.kind === 'update' && (
            <CartModeBanner action={action} className={styles.emptyBanner} />
          )}
          <EmptyCart />
        </main>
      </>
    );
  }

  let checkout;
  if (quickSend) {
    checkout = (
      <Button
        block
        iconEnd="arrow"
        disabled={action.disabled || !tabKnown}
        loading={placing}
        onClick={() => void sendNow()}
      >
        {t('page.sendToKitchen')}
      </Button>
    );
  } else if (action.kind === 'checkout') {
    checkout = (
      <Button href="/checkout/details/" block iconEnd="arrow" disabled={action.disabled}>
        {t('page.checkout')}
      </Button>
    );
  } else {
    checkout = (
      <Button
        block
        iconEnd={action.kind === 'addRound' ? 'arrow' : undefined}
        iconStart={action.kind === 'update' ? 'check' : undefined}
        disabled={action.disabled}
        loading={action.busy}
        onClick={action.run}
      >
        {action.kind === 'addRound' ? t('tab.add') : t('editing.update')}
      </Button>
    );
  }

  return (
    <>
      {renderHeader()}
      <Columns>
        <main id="main" className={styles.main}>
          <Breadcrumbs
            items={[
              { label: t('breadcrumbs.menu'), href: '/menu/' },
              { label: t('breadcrumbs.cart') },
            ]}
          />
          <div className={cx(styles.pageHead, 'hide-mobile')}>
            <h1 className="t-display">{t('meta.title')}</h1>
            <Button href="/menu/" variant="secondary" size="sm" iconStart="plus">
              {t('page.addMoreItems')}
            </Button>
          </div>
          <CartModeBanner action={action} />
          {quickSend && (
            <p className={styles.orderingAs}>
              {t.rich('page.orderingAs', { b: (c) => <b>{c}</b> }, { name: remembered.name })} ·{' '}
              <button type="button" className={styles.notYou} onClick={forgetMe}>
                {t('page.notYou')}
              </button>
            </p>
          )}
          {mode === 'delivery' && <DeliveryCard id="cart-area" />}
          <MinimumOrderNotice />
          <section aria-labelledby="cart-items">
            <div className={cx(styles.itemsHead, 'hide-desktop')}>
              <h2 id="cart-items" className="t-h2">
                {t.plural('itemCount', bill.itemCount)}
              </h2>
              <Link href="/menu/" className={styles.addMore}>
                <Icon name="plus" size="xs" />
                {t('page.addMore')}
              </Link>
            </div>
            <ul className={styles.panel} aria-label={t('page.itemsLabel')}>
              {rows.map((row, i) => (
                <CartLineItem key={row.line.key} row={row} discounts={discounts[i]} />
              ))}
            </ul>
          </section>
          <CartSuggestions />
          <KitchenNote value={kitchenNote} onChange={setKitchenNote} />
          {/* Only when the package has promo codes (restaurant-backend › ADR-068). */}
          {branch.promoCodes !== false && <PromoCard action={action} />}
          <section className={cx(styles.bill, 'hide-desktop')} aria-labelledby="bill-m">
            <h2 id="bill-m" className="t-h3">
              {t('page.billSummary')}
            </h2>
            <PriceSummary bill={bill} variant="split" />
          </section>
        </main>

        <aside className={cx(styles.aside, 'hide-mobile')} aria-labelledby="bill-d">
          <h2 id="bill-d" className="t-h2">
            {t('page.billSummary')}
          </h2>
          <PriceSummary bill={bill} variant="split" showCount />
          <p className={cx('t-small', styles.eta)}>
            <Icon name="clock" size="xs" />
            {eta.now}
          </p>
          {checkout}
        </aside>
      </Columns>

      <div className={cx(styles.actionbar, 'hide-desktop')}>
        <p className={styles.etaBar}>
          <span className={styles.etaPill}>
            <Icon name="clock" size="xs" />
            {eta.after}
          </span>
        </p>
        <div className={styles.total}>
          <span className={styles.totalAmt}>{money.format(bill.total)}</span>
          <span className="t-small c3">{t('page.totalLabel')}</span>
        </div>
        {checkout}
      </div>
      {payment.prompt !== null && <OrderPaymentDialog {...payment} />}
    </>
  );
}
