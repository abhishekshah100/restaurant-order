'use client';

import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Chip, DishVegMark, Icon, QuantityStepper, SearchField, VegMark } from '@/components/ui';
import { useMinute } from '@/hooks/useOffers';
import { isAvailable, type MenuCatalog } from '@/lib/menu';
import {
  dishCount,
  hasChoices,
  hasExtras,
  plainKey,
  sizeButtons,
  sizeName,
  type PadLines,
} from '@/lib/orderPad';
import { bestOffer } from '@/lib/promotions';
import { isMixedVeg, lineVeg } from '@/lib/vegMarks';
import type { CategoryId, Dish, Price } from '@/types/menu';
import type { AutoOffer } from '@/types/promotion';
import bannerStyles from '../../menu/OfferBanner.module.css';
import offerStyles from '../../menu/OfferPrice.module.css';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './OrderPad.module.css';

/**
 * The pad's menu: search, a chip per category, and the dishes by category. A dish without
 * choices (one size or none) adds with one tap and then shows a stepper; a dish with several
 * sizes and nothing else to choose shows a button per size; a dish with choices opens them.
 * Tapping a dish's name opens its add-ons, leave-outs and a note. The search and category are
 * the pad's (kept while it's open). A dish with an offer on (happy hour) shows the offer price
 * and the menu price struck through, and a banner above the search says what's on, so the
 * waiter can tell the guest.
 */
export function PadMenu({
  menu,
  offers,
  lines,
  query,
  onQuery,
  category,
  onCategory,
  lead,
  top,
  onAdd,
  onChoose,
  onQuantity,
}: {
  menu: MenuCatalog;
  /** The dine-in offers on now. */
  offers: readonly AutoOffer[];
  lines: PadLines;
  query: string;
  onQuery: (query: string) => void;
  category: CategoryId | 'all';
  onCategory: (category: CategoryId | 'all') => void;
  /** First of all: a phone order's number. */
  lead?: ReactNode;
  /** Above the dishes, below the search: "Same again". */
  top?: ReactNode;
  /** Adds one of the dish, in this size (else its usual configuration). */
  onAdd: (dish: Dish, variantId?: string) => void;
  onChoose: (dish: Dish) => void;
  onQuantity: (key: string, quantity: number) => void;
}) {
  const t = useContent('common');
  const setQuery = onQuery;
  const setCategory = onCategory;
  const searching = query.trim().length > 0;

  const sections = searching
    ? [{ id: 'results', name: '', dishes: menu.searchDishes(query) }]
    : menu.categories
        .filter((c) => category === 'all' || c.id === category)
        .map((c) => ({ id: c.id, name: c.name, dishes: menu.dishesIn(c.id) }))
        .filter((section) => section.dishes.length > 0);

  return (
    <div className={styles.menu}>
      {lead}
      <div className={styles.filters}>
        <PadOfferBanners
          menu={menu}
          offers={offers}
          onShow={(id) => {
            setQuery('');
            setCategory(id);
          }}
        />
        <SearchField
          value={query}
          onChange={setQuery}
          label={t('adminOrderPad.search')}
          placeholder={t('adminOrderPad.search')}
        />
        {!searching && (
          <div className={styles.chips} role="group" aria-label={t('adminOrderPad.categories')}>
            <Chip pressed={category === 'all'} onClick={() => setCategory('all')}>
              {t('adminOrderPad.all')}
            </Chip>
            {menu.categories.map((c) => (
              <Chip key={c.id} pressed={category === c.id} onClick={() => setCategory(c.id)}>
                {c.shortName ?? c.name}
              </Chip>
            ))}
          </div>
        )}
      </div>

      {top}

      {sections.map((section) => (
        <section key={section.id} className={styles.section} aria-label={section.name || undefined}>
          {section.name && <h3 className={styles.sectionTitle}>{section.name}</h3>}
          {section.dishes.length > 0 ? (
            <ul className={styles.dishes}>
              {section.dishes.map((dish) => (
                <PadDishRow
                  key={dish.slug}
                  dish={dish}
                  offers={offers}
                  lines={lines}
                  onAdd={onAdd}
                  onChoose={onChoose}
                  onQuantity={onQuantity}
                />
              ))}
            </ul>
          ) : (
            <p className={styles.none}>{t('adminOrderPad.noMatch', { query: query.trim() })}</p>
          )}
        </section>
      ))}
    </div>
  );
}

function PadDishRow({
  dish,
  offers,
  lines,
  onAdd,
  onChoose,
  onQuantity,
}: {
  dish: Dish;
  offers: readonly AutoOffer[];
  lines: PadLines;
  onAdd: (dish: Dish, variantId?: string) => void;
  onChoose: (dish: Dish) => void;
  onQuantity: (key: string, quantity: number) => void;
}) {
  const t = useContent('common');
  const offer = bestOffer(offers, dish, dish.price);
  const choices = hasChoices(dish);
  const sizes = sizeButtons(dish);
  const count = dishCount(lines, dish.slug);
  const taken = (variantId?: string) =>
    lines.find((l) => l.key === plainKey(dish, variantId))?.quantity ?? 0;
  // What one tap added: the stepper (or each size's button) shows it. A line with extras or a
  // note is one of its own, changed on the review.
  const plain = sizes.length > 0 ? sizes.reduce((n, s) => n + taken(s.id), 0) : taken();
  const available = isAvailable(dish);
  // Tapping the name: add-ons, leave-outs or a note (a dish with choices opens them with Add).
  const opensExtras = available && !choices;

  let action;
  if (!available) {
    action = <span className={styles.unavailable}>{t('adminOrderPad.unavailable')}</span>;
  } else if (sizes.length > 0) {
    action = null;
  } else if (!choices && plain > 0) {
    action = (
      <QuantityStepper
        value={plain}
        min={0}
        size="sm"
        itemName={dish.name}
        onChange={(next) => onQuantity(plainKey(dish), next)}
      />
    );
  } else {
    action = (
      <button
        type="button"
        className={styles.add}
        onClick={() => (choices ? onChoose(dish) : onAdd(dish))}
        aria-label={t(choices ? 'adminOrderPad.chooseLabel' : 'adminOrderPad.addLabel', {
          dish: dish.name,
        })}
      >
        {t('adminOrderPad.add')}
      </button>
    );
  }

  // "2 added": with choices, all of them; else those with extras or a note, which no stepper or
  // size button shows.
  const added = choices ? count : count - plain;
  const text = (
    <>
      <span className={styles.dishName}>{dish.name}</span>
      <span className={styles.dishMeta}>
        <PadPrice price={offer ? dish.price - offer.unitDiscount : dish.price} was={dish.price} />
        {opensExtras && hasExtras(dish) && (
          <span className={styles.extras}>{t('adminOrderPad.extras')}</span>
        )}
        {added > 0 && (
          <span className={styles.added}>{t.plural('adminOrderPad.added', added)}</span>
        )}
      </span>
    </>
  );

  return (
    <li className={styles.dish} data-off={!available || undefined}>
      <DishVegMark dish={dish} className={styles.veg} />
      {opensExtras ? (
        <button
          type="button"
          className={`${styles.dishText} ${styles.dishOpen}`}
          onClick={() => onChoose(dish)}
          aria-label={t('adminOrderPad.extrasLabel', { dish: dish.name })}
        >
          {text}
        </button>
      ) : (
        <span className={styles.dishText}>{text}</span>
      )}
      {action}
      {available && sizes.length > 0 && (
        <div className={styles.sizes}>
          {sizes.map((size) => {
            const name = sizeName(sizes, size);
            const count = taken(size.id);
            return (
              <button
                key={size.id}
                type="button"
                className={styles.size}
                disabled={size.available === false}
                data-taken={count > 0 || undefined}
                onClick={() => onAdd(dish, size.id)}
                aria-label={t('adminOrderPad.addSize', { size: name, dish: dish.name })}
              >
                {isMixedVeg(dish) && <VegMark veg={lineVeg(dish, size.id)} />}
                <span>{name}</span>
                <span className={styles.sizePrice}>
                  <PadPrice
                    price={size.price - (bestOffer(offers, dish, size.price)?.unitDiscount ?? 0)}
                    was={size.price}
                  />
                </span>
                {count > 0 && <span className={styles.sizeCount}>×{count}</span>}
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
}

/**
 * A price on the pad. With an offer on (happy hour) the offer price comes first and the menu
 * price follows struck through, as the guest's menu shows it; screen readers hear "₹159, was
 * ₹199".
 */
export function PadPrice({ price, was }: { price: Price; was: Price }) {
  const t = useContent('menu');
  const { money } = useAdminWorkspace();
  if (was <= price) return <>{money.format(price)}</>;
  const now = money.format(price);
  const before = money.format(was);
  return (
    <span className={offerStyles.offer}>
      <span aria-hidden="true">{now}</span>
      <s className={offerStyles.was} aria-hidden="true">
        {before}
      </s>
      <span className="visually-hidden">{t('dish.offerPrice', { price: now, was: before })}</span>
    </span>
  );
}

/**
 * What's on now, as the guest's menu says it: "Happy hour · 20% off Beverages till 7:00 PM"
 * (branch time), with a button to show that category. Nothing when no offer is on.
 */
function PadOfferBanners({
  menu,
  offers,
  onShow,
}: {
  menu: MenuCatalog;
  offers: readonly AutoOffer[];
  onShow: (category: CategoryId) => void;
}) {
  const t = useContent('menu');
  const { money, clock } = useAdminWorkspace();
  const minute = useMinute();
  if (offers.length === 0 || minute === null) return null;
  const now = new Date(minute);
  return offers.map((offer) => {
    // One category: named, with a button to show it. Anything else: "selected dishes".
    const only =
      offer.scope.categories?.length === 1 && !offer.scope.dishes?.length
        ? menu.categories.find((c) => c.id === offer.scope.categories?.[0])
        : undefined;
    const words = {
      name: offer.name,
      what: only?.name ?? t('offers.selected'),
      time: clock.time(clock.localTimestamp(0, offer.to, now)),
    };
    const bold = { b: (chunk: React.ReactNode) => <b>{chunk}</b> };
    return (
      <p key={offer.id} className={bannerStyles.banner} role="status">
        <Icon name="tag" size="sm" />
        <span className={bannerStyles.text}>
          {offer.type === 'priceOverride'
            ? t.rich('offers.bannerPrice', bold, { ...words, price: money.format(offer.value) })
            : t.rich('offers.banner', bold, {
                ...words,
                discount: offer.type === 'percent' ? `${offer.value}%` : money.format(offer.value),
              })}
        </span>
        {only && (
          <button
            type="button"
            className={`${bannerStyles.link} ${styles.offerShow}`}
            onClick={() => onShow(only.id)}
          >
            {t('offers.link', { category: only.name })}
            <Icon name="chev" size="xs" />
          </button>
        )}
      </p>
    );
  });
}
