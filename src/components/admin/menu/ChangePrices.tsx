'use client';

import { memo, useCallback, useId, useMemo, useState } from 'react';
import { isApiError } from '@/api/client';
import type { ChangePricesRequest, PriceNow } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useChangePrices } from '@/api/mutations';
import { Banner, Button, Chip, Dialog, DishVegMark, Icon, Input } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { MenuCatalog } from '@/lib/menu';
import {
  ROUND_STEPS,
  isBigMove,
  priceRowsOf,
  ruledPrice,
  startingStep,
  typedAmount,
  typedPrice,
  type PriceRow,
  type PriceRule,
} from '@/lib/menuPrices';
import type { Dish, Price } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ChangePrices.module.css';

const PRESETS = [5, 10, 15] as const;

/** A dish with its prices as they were when the window opened. */
interface PricedDish {
  dish: Dish;
  rows: readonly PriceRow[];
}

/** What staff typed for a dish, by size ("" for its own price). */
type Typed = Readonly<Record<string, string>>;
const NOTHING_TYPED: Typed = {};

interface Change {
  dish: Dish;
  row: PriceRow;
  price: Price;
}

const inputId = (slug: string, size: string) => `price-${slug}-${size || 'own'}`;
const nameOf = (dish: string, size: string) => (size ? `${dish}, ${size}` : dish);

/** The new price of a row: typed by hand, else the rule's, else as it is; null: typed wrong. */
const newPrice = (row: PriceRow, typed: Typed, rule: PriceRule | null): Price | null => {
  const text = typed[row.size];
  if (text !== undefined) return typedPrice(text);
  return rule ? ruledPrice(row.was, rule) : row.was;
};

/**
 * Many prices at once (Menu › More › Change prices, or a list narrowed to a few): +5% and the
 * like, or an amount, rounded; every new price beside the old one to type over; dishes and
 * categories unticked to leave them alone. One Save changes them all, or none when a colleague
 * changed one meanwhile (it's named, and what was typed stays). A price moving by more than half
 * is asked about once more. Saved, the old prices can be put back until the window is closed.
 */
export function ChangePrices({
  menu,
  dishes,
  onClose,
}: {
  menu: MenuCatalog;
  dishes: readonly Dish[];
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const change = useChangePrices();
  // Kept as opened: a price someone changes meanwhile is told, never slipped in under a "+5%".
  const [priced, setPriced] = useState<readonly PricedDish[]>(() =>
    dishes.map((dish) => ({ dish, rows: priceRowsOf(dish) })),
  );
  const [preset, setPreset] = useState<number | 'other' | null>(null);
  const [direction, setDirection] = useState<PriceRule['direction']>('raise');
  const [unit, setUnit] = useState<PriceRule['unit']>('percent');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState(() =>
    startingStep(priced.flatMap(({ rows }) => rows.map((r) => r.was))),
  );
  const [typed, setTyped] = useState<Readonly<Record<string, Typed>>>({});
  /** Unticked dishes: they stay as they are. */
  const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set());
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState<'big' | 'leave' | null>(null);
  const [moved, setMoved] = useState<readonly { name: string; price: Price | null }[]>([]);
  /** Saved: what was sent, to put it back. */
  const [saved, setSaved] = useState<ChangePricesRequest['prices'] | null>(null);

  const rule = useMemo((): PriceRule | null => {
    if (preset === null) return null;
    if (preset !== 'other') return { direction: 'raise', unit: 'percent', by: preset, step };
    const by = typedAmount(amount);
    return by === null ? null : { direction, unit, by, step };
  }, [preset, amount, direction, unit, step]);

  const rows = priced.flatMap(({ dish, rows: own }) =>
    left.has(dish.slug)
      ? []
      : own.map((row) => ({
          dish,
          row,
          price: newPrice(row, typed[dish.slug] ?? NOTHING_TYPED, rule),
        })),
  );
  const wrong = rows.find((r) => r.price === null);
  const changes = rows.filter((r): r is Change => r.price !== null && r.price !== r.row.was);
  const big = changes.filter((c) => isBigMove(c.row.was, c.price));

  // Its categories in menu order (dishes found by a search are grouped the same way).
  const sections = menu.categories
    .map((category) => ({
      category,
      dishes: priced.filter(({ dish }) => dish.categoryId === category.id),
    }))
    .filter((section) => section.dishes.length > 0);

  const tick = useCallback((slugs: readonly string[], on: boolean) => {
    setLeft((all) => {
      const next = new Set(all);
      for (const slug of slugs) {
        if (on) next.delete(slug);
        else next.add(slug);
      }
      return next;
    });
  }, []);

  const type = useCallback((slug: string, size: string, text: string | null) => {
    setTyped((all) => {
      const { [size]: _was, ...rest } = all[slug] ?? NOTHING_TYPED;
      return { ...all, [slug]: text === null ? rest : { ...rest, [size]: text } };
    });
  }, []);

  /** Someone changed some meanwhile: named, and the list has what they are now. */
  const takeNow = (prices: readonly PriceNow[]) => {
    setMoved(
      prices.map((p) => {
        const found = priced.find(({ dish }) => dish.slug === p.dish);
        const size = found?.rows.find((r) => r.size === (p.size ?? ''))?.sizeName ?? '';
        return { name: nameOf(found?.dish.name ?? p.dish, size), price: p.price };
      }),
    );
    setPriced((all) =>
      all.flatMap(({ dish, rows: own }) => {
        const now = own.flatMap((row) => {
          const found = prices.find((p) => p.dish === dish.slug && (p.size ?? '') === row.size);
          if (!found) return [row];
          return found.price === null ? [] : [{ ...row, was: found.price }];
        });
        return now.length > 0 ? [{ dish, rows: now }] : [];
      }),
    );
  };

  const failed = (error: unknown) =>
    showToast(failedMessage(t, error, t('adminMenu.failed')), { tone: 'error' });

  const save = () => {
    setAsking(null);
    const prices = changes.map(({ dish, row, price }) => ({
      dish: dish.slug,
      ...(row.size ? { size: row.size } : {}),
      was: row.was,
      price,
    }));
    change.mutate(
      { branchId: branch.id, body: { prices } },
      {
        onSuccess: () => setSaved(prices),
        onError: (error) => {
          if (isApiError(error, 'prices_changed')) takeNow(error.body?.prices ?? []);
          else failed(error);
        },
      },
    );
  };

  const submit = () => {
    setTried(true);
    if (wrong) {
      document.getElementById(inputId(wrong.dish.slug, wrong.row.size))?.focus();
    } else if (big.length > 0) setAsking('big');
    else save();
  };

  const putBack = () => {
    if (!saved) return;
    const prices = saved.map(({ was, price, ...rest }) => ({ ...rest, was: price, price: was }));
    change.mutate(
      { branchId: branch.id, body: { prices } },
      {
        onSuccess: () => {
          showToast(t('adminMenu.prices.putBackDone'), { tone: 'success' });
          onClose();
        },
        onError: (error) => {
          if (isApiError(error, 'prices_changed')) {
            showToast(t('adminMenu.prices.putBackMoved'), { tone: 'error' });
          } else failed(error);
        },
      },
    );
  };

  /** Closing: not while it saves, and asked first when prices would be lost. */
  const leave = () => {
    if (change.isPending) return;
    if (!saved && (changes.length > 0 || wrong)) setAsking('leave');
    else onClose();
  };

  if (saved) {
    return (
      <Dialog
        open
        onClose={leave}
        presentation="panel"
        className={styles.panel}
        title={t('adminMenu.prices.title')}
        footer={
          <div className={styles.actions}>
            <Button
              variant="secondary"
              iconStart="history"
              loading={change.isPending}
              onClick={putBack}
            >
              {t('adminMenu.prices.putBack')}
            </Button>
            <Button iconStart="check" disabled={change.isPending} onClick={onClose}>
              {t('adminMenu.prices.close')}
            </Button>
          </div>
        }
      >
        <div className={styles.done} role="status">
          <Icon name="checkc" size="lg" className={styles.doneIcon} />
          <p className={styles.doneTitle}>{t.plural('adminMenu.prices.done', saved.length)}</p>
          <p>{t('adminMenu.prices.doneBody')}</p>
        </div>
      </Dialog>
    );
  }

  return (
    <>
      <Dialog
        open
        onClose={leave}
        presentation="panel"
        className={styles.panel}
        title={t('adminMenu.prices.title')}
        footer={
          <Button
            block
            iconStart="check"
            disabled={changes.length === 0 && !wrong}
            loading={change.isPending}
            onClick={submit}
          >
            {changes.length > 0 || wrong
              ? t.plural('adminMenu.prices.save', changes.length)
              : t('adminMenu.prices.nothing')}
          </Button>
        }
      >
        <div className={styles.body}>
          {moved.length > 0 && (
            <Banner tone="warn" icon="alert" live="assertive">
              <strong>{t('adminMenu.prices.movedTitle')}</strong>
              <ul className={styles.moved}>
                {moved.map(({ name, price }) => (
                  <li key={name}>
                    {price === null
                      ? t('adminMenu.prices.movedGone', { dish: name })
                      : t('adminMenu.prices.movedTo', {
                          dish: name,
                          price: money.formatExact(price),
                        })}
                  </li>
                ))}
              </ul>
              {t('adminMenu.prices.movedCheck')}
            </Banner>
          )}

          <div className={styles.rule}>
            <Choice label={t('adminMenu.prices.by')}>
              {PRESETS.map((by) => (
                <Chip
                  key={by}
                  pressed={preset === by}
                  onClick={() => setPreset(preset === by ? null : by)}
                >
                  {t('adminMenu.prices.raiseBy', { by })}
                </Chip>
              ))}
              <Chip
                pressed={preset === 'other'}
                onClick={() => setPreset(preset === 'other' ? null : 'other')}
              >
                {t('adminMenu.prices.other')}
              </Chip>
            </Choice>
            {preset === 'other' && (
              <div className={styles.other}>
                <Choice label={t('adminMenu.prices.direction')} hideLabel>
                  {(['raise', 'lower'] as const).map((d) => (
                    <Chip key={d} pressed={direction === d} onClick={() => setDirection(d)}>
                      {t(`adminMenu.prices.${d}`)}
                    </Chip>
                  ))}
                </Choice>
                <Input
                  id="prices-by"
                  label={t('adminMenu.prices.amount')}
                  hideLabel
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={8}
                  className={styles.by}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <Choice label={t('adminMenu.prices.unit')} hideLabel>
                  {(['percent', 'amount'] as const).map((u) => (
                    <Chip key={u} pressed={unit === u} onClick={() => setUnit(u)}>
                      {u === 'percent' ? t('adminMenu.prices.percent') : region.currency.symbol}
                    </Chip>
                  ))}
                </Choice>
              </div>
            )}
            {preset !== null && (
              <Choice label={t('adminMenu.prices.round')}>
                {ROUND_STEPS.map((s) => (
                  <Chip key={s} pressed={step === s} onClick={() => setStep(s)}>
                    {s}
                  </Chip>
                ))}
              </Choice>
            )}
            <p className={styles.hint}>{t('adminMenu.prices.hint')}</p>
          </div>

          {sections.map(({ category, dishes: own }) => {
            const slugs = own.map(({ dish }) => dish.slug);
            const on = slugs.filter((slug) => !left.has(slug)).length;
            return (
              <section key={category.id} aria-label={category.name}>
                <label className={styles.category}>
                  <input
                    type="checkbox"
                    aria-label={t('adminMenu.prices.category', { category: category.name })}
                    checked={on === slugs.length}
                    ref={(box) => {
                      if (box) box.indeterminate = on > 0 && on < slugs.length;
                    }}
                    onChange={() => tick(slugs, on < slugs.length)}
                  />
                  <span>{category.name}</span>
                </label>
                <ul className={styles.list}>
                  {own.map(({ dish, rows: dishRows }) => (
                    <DishPrices
                      key={dish.slug}
                      dish={dish}
                      rows={dishRows}
                      typed={typed[dish.slug] ?? NOTHING_TYPED}
                      rule={rule}
                      on={!left.has(dish.slug)}
                      tried={tried}
                      onTick={tick}
                      onType={type}
                    />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </Dialog>

      {asking === 'big' && (
        <Dialog
          open
          onClose={() => setAsking(null)}
          presentation="adaptive"
          title={t('adminMenu.prices.bigTitle')}
          description={t('adminMenu.prices.bigBody')}
          footer={
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setAsking(null)}>
                {t('adminMenu.prices.check')}
              </Button>
              <Button iconStart="check" onClick={save}>
                {t('adminMenu.prices.saveAnyway')}
              </Button>
            </div>
          }
        >
          <ul className={styles.bigList}>
            {big.map(({ dish, row, price }) => (
              <li key={inputId(dish.slug, row.size)}>
                <span>{nameOf(dish.name, row.sizeName)}</span>
                <strong>
                  {t('adminMenu.prices.move', {
                    before: money.formatExact(row.was),
                    after: money.formatExact(price),
                  })}
                </strong>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {asking === 'leave' && (
        <Dialog
          open
          onClose={() => setAsking(null)}
          presentation="adaptive"
          title={t('adminMenu.prices.leaveTitle')}
          footer={
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setAsking(null)}>
                {t('adminMenu.prices.stay')}
              </Button>
              <Button onClick={onClose}>{t('adminMenu.prices.leave')}</Button>
            </div>
          }
        >
          <p>{t('adminMenu.prices.leaveBody')}</p>
        </Dialog>
      )}
    </>
  );
}

/** A row of chips to pick one from, with what it's for. */
function Choice({
  label,
  hideLabel,
  children,
}: {
  label: string;
  hideLabel?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles.choice} role="group" aria-labelledby={id}>
      <span id={id} className={hideLabel ? 'visually-hidden' : styles.choiceLabel}>
        {label}
      </span>
      {children}
    </div>
  );
}

/** A dish: its tick, then each price, old and new. Kept as it is while others are typed in. */
const DishPrices = memo(function DishPrices({
  dish,
  rows,
  typed,
  rule,
  on,
  tried,
  onTick,
  onType,
}: {
  dish: Dish;
  rows: readonly PriceRow[];
  typed: Typed;
  rule: PriceRule | null;
  on: boolean;
  tried: boolean;
  onTick: (slugs: readonly string[], on: boolean) => void;
  onType: (slug: string, size: string, text: string | null) => void;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const prices = rows.map((row) => (on ? newPrice(row, typed, rule) : row.was));
  const changes = prices.some((price, i) => price !== null && price !== rows[i]?.was);
  return (
    <li className={styles.dish} data-off={!on || undefined}>
      <label className={styles.name}>
        <input
          type="checkbox"
          checked={on}
          onChange={(event) => onTick([dish.slug], event.target.checked)}
        />
        <DishVegMark dish={dish} />
        <span>{dish.name}</span>
      </label>
      {rows.map((row, i) => {
        const price = prices[i] ?? null;
        const byHand = typed[row.size] !== undefined;
        const note =
          !on || price === null
            ? undefined
            : isBigMove(row.was, price)
              ? t('adminMenu.prices.big')
              : rule && !byHand && price === row.was
                ? t('adminMenu.prices.tooSmall', { price: money.formatExact(row.was) })
                : undefined;
        return (
          <div key={row.size} className={styles.price} data-sized={row.size ? true : undefined}>
            {row.sizeName && <span className={styles.size}>{row.sizeName}</span>}
            <span className={styles.was}>{money.formatExact(row.was)}</span>
            <Icon name="arrow" size="xs" className={styles.arrow} />
            <Input
              id={inputId(dish.slug, row.size)}
              label={t('adminMenu.prices.newPrice', { dish: nameOf(dish.name, row.sizeName) })}
              hideLabel
              inputMode="decimal"
              autoComplete="off"
              maxLength={10}
              disabled={!on}
              className={styles.new}
              data-changed={(price !== null && price !== row.was) || undefined}
              value={on && byHand ? typed[row.size] : String(price ?? '')}
              onFocus={(event) => event.target.select()}
              onChange={(event) => onType(dish.slug, row.size, event.target.value)}
              // Emptied: back to what the percentage makes of it.
              onBlur={(event) => {
                if (!event.target.value.trim()) onType(dish.slug, row.size, null);
              }}
              data-wrong={price === null || undefined}
            />
            {price === null && tried ? (
              <p className={styles.bad} role="alert">
                {t('adminMenu.prices.bad')}
              </p>
            ) : (
              note && <p className={styles.note}>{note}</p>
            )}
          </div>
        );
      })}
      {changes && dish.combo?.savings ? (
        <p className={styles.note}>
          {t('adminMenu.prices.saving', { amount: money.formatExact(dish.combo.savings) })}
        </p>
      ) : null}
    </li>
  );
});
