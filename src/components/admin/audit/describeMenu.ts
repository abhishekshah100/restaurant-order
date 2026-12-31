import type { AuditEvent } from '@/api/contracts';
import type { PromoRulesView } from '../settings/offers/usePromoText';
import type { AuditText, AuditWords } from './auditWords';

/** What a dish cost, as the log keeps it: its (cheapest) price, and each size's. */
interface RecordedPrice {
  price?: number;
  sizes?: { name: string; price: number }[];
}

/** One of the prices changed together. */
interface RecordedChange {
  dish: string;
  size?: string;
  before: number;
  after: number;
}

/** Dishes, prices and promo codes in words; undefined for another area's entry. */
export function describeMenu(event: AuditEvent, w: AuditWords): AuditText | undefined {
  const { t, money, promoText, promoRules, d, num, str, join, say } = w;
  switch (event.action) {
    case 'menu.priceChanged': {
      const [was, is] = [d.before, d.after] as (RecordedPrice | undefined)[];
      const price = (n: unknown) => (typeof n === 'number' ? money.formatExact(n) : '–');
      // With sizes, `price` is only the cheapest: name each size that changed.
      const sizes = (is?.sizes ?? []).flatMap(({ name, price: after }) => {
        const before = was?.sizes?.find((s) => s.name === name)?.price;
        return before === after
          ? []
          : [{ label: name, before: price(before), after: price(after) }];
      });
      if (was?.sizes && sizes.length > 1) {
        return {
          title: say('menu_sizePricesChanged', { dish: str('dish') }),
          changes: sizes,
        };
      }
      const [size] = was?.sizes ? sizes : [];
      return {
        title: say('menu_priceChanged', {
          dish: size ? `${str('dish')}, ${size.label}` : str('dish'),
          before: size?.before ?? price(was?.price),
          after: size?.after ?? price(is?.price),
        }),
      };
    }
    case 'menu.pricesChanged': {
      const changes = Array.isArray(d.changes) ? (d.changes as RecordedChange[]) : [];
      return {
        title: t.plural('adminAudit.actions.menu_pricesChanged', num('count') ?? changes.length),
        changes: changes.map(({ dish, size, before, after }) => ({
          label: size ? `${dish}, ${size}` : dish,
          before: money.formatExact(before),
          after: money.formatExact(after),
        })),
      };
    }
    case 'menu.availabilityChanged': {
      const stateOf = (side: unknown) => {
        const v = (side ?? {}) as {
          availability?: { status?: string };
          sizesOff?: string[];
        };
        const status = v.availability?.status;
        const known = (['available', 'sold-out', 'unavailable-today'] as const).find(
          (k) => k === status,
        );
        const words2 = known ? t(`adminAudit.details.availability.${known}`) : (status ?? '');
        return v.sizesOff && v.sizesOff.length > 0
          ? `${words2} (${t('adminAudit.details.sizesOff', { sizes: v.sizesOff.join(', ') })})`
          : words2;
      };
      return {
        title: say('menu_availabilityChanged', {
          dish: str('dish'),
          before: stateOf(d.before),
          after: stateOf(d.after),
        }),
      };
    }
    case 'menu.dishRemoved':
      return { title: say('menu_dishRemoved', { dish: str('dish') }) };
    case 'promo.added':
    case 'promo.removed': {
      const rules = (d.after ?? d.before ?? {}) as PromoRulesView;
      return {
        title: say(event.action.replace('.', '_'), { code: str('code') }),
        detail: join(promoText.discount(rules), promoText.minOrder(rules)),
      };
    }
    case 'promo.changed': {
      const before = promoRules((d.before ?? {}) as PromoRulesView);
      const after = promoRules((d.after ?? {}) as PromoRulesView);
      return {
        title: say('promo_changed', { code: str('code') }),
        changes: (Object.keys(after) as (keyof typeof after)[])
          .filter((field) => before[field] !== after[field])
          .map((field) => ({
            label: t(`adminAudit.details.promo.${field}`),
            before: before[field],
            after: after[field],
          })),
      };
    }
    default:
      return undefined;
  }
}
