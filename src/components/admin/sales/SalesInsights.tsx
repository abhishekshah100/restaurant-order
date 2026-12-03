'use client';

import { useState } from 'react';
import type { SalesCancellations, SalesHeat, SalesProfit, SalesStaff } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Chip } from '@/components/ui';
import { cx } from '@/lib/cx';
import { hourWindow, shareOf } from '@/lib/salesReport';
import { MeterList } from './MeterList';
import styles from './Sales.module.css';
import own from './SalesInsights.module.css';

/*
 * The advanced sales report's insights: each staff member's work, the busiest weekday × hour,
 * cancellations in detail, and (with Inventory) profit per dish. Each a card like the rest of
 * the report, readable on a phone without scrolling sideways.
 */

type Amount = (value: number) => string;

/** "32.5%" from basis points. */
const percent = (bp: number) => `${(bp / 100).toFixed(bp % 100 === 0 ? 0 : 1)}%`;

/** Each staff member's work, most sales first; the guests' own orders apart, last. */
export function StaffPerformance({ staff, amount }: { staff: SalesStaff[]; amount: Amount }) {
  const t = useContent('common');
  const people = staff.filter((s) => s.id !== null);
  const guests = staff.find((s) => s.id === null);
  const rows = guests ? [...people, guests] : people;
  return (
    <section className={styles.card} aria-labelledby="sales-staff">
      <div className={styles.cardHead}>
        <div>
          <h2 id="sales-staff" className={styles.cardTitle}>
            {t('adminSales.staff.title')}
          </h2>
          <p className={styles.cardHint}>{t('adminSales.staff.hint')}</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className={styles.empty}>{t('adminSales.staff.empty')}</p>
      ) : (
        <ul className={own.people}>
          {rows.map((s) => {
            const average = s.ordersTaken > 0 ? s.sales / s.ordersTaken : 0;
            const stats: { key: string; label: string; value: string; tone?: string }[] = [
              {
                key: 'orders',
                label: t('adminSales.staff.stats.orders'),
                value: String(s.ordersTaken),
              },
              { key: 'sales', label: t('adminSales.staff.stats.sales'), value: amount(s.sales) },
              {
                key: 'average',
                label: t('adminSales.staff.stats.average'),
                value: amount(average),
              },
              ...(s.id !== null
                ? [
                    {
                      key: 'collected',
                      label: t('adminSales.staff.stats.collected'),
                      value: amount(s.collected),
                    },
                    { key: 'tips', label: t('adminSales.staff.stats.tips'), value: amount(s.tips) },
                    {
                      key: 'discounts',
                      label: t('adminSales.staff.stats.discounts'),
                      value: amount(s.discounts),
                    },
                    {
                      key: 'refunds',
                      label: t('adminSales.staff.stats.refunds'),
                      value: t('adminSales.staff.count', {
                        count: s.refunds,
                        amount: amount(s.refunded),
                      }),
                      ...(s.refunds > 0 ? { tone: own.attention } : {}),
                    },
                  ]
                : []),
              {
                key: 'cancelled',
                label: t('adminSales.staff.stats.cancelled'),
                value: t('adminSales.staff.count', {
                  count: s.cancellations,
                  amount: amount(s.cancelledValue),
                }),
                ...(s.cancellations > 0 ? { tone: own.attention } : {}),
              },
            ];
            return (
              <li key={s.id ?? 'guests'} className={own.person}>
                <p className={own.personName}>
                  {s.id === null ? t('adminSales.staff.guests') : s.name}
                  {s.id === null && (
                    <span className={own.personHint}>{t('adminSales.staff.guestsHint')}</span>
                  )}
                </p>
                <dl className={own.stats}>
                  {stats.map((stat) => (
                    <div key={stat.key}>
                      <dt>{stat.label}</dt>
                      <dd className={stat.tone}>{stat.value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The busiest weekday × hour, as a grid shaded by sales; a square opens its numbers. */
export function BusiestTimes({
  heatmap,
  amount,
  orders,
}: {
  heatmap: SalesHeat[];
  amount: Amount;
  orders: (count: number) => string;
}) {
  const t = useContent('common');
  const days = t.get('adminSales.weekdays') as readonly string[];
  const longDays = t.get('adminSales.weekdaysLong') as readonly string[];
  const [picked, setPicked] = useState<{ weekday: number; hour: number } | null>(null);
  const withOrders = heatmap.filter((c) => c.orders > 0);
  const hours = withOrders.map((c) => c.hour);
  const from = hours.length > 0 ? Math.min(...hours) : 0;
  const to = hours.length > 0 ? Math.max(...hours) : -1;
  const columns = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const cellOf = (weekday: number, hour: number) =>
    heatmap.find((c) => c.weekday === weekday && c.hour === hour);
  const top = Math.max(0, ...withOrders.map((c) => c.netSales));
  const peak = [...withOrders].sort((a, b) => b.netSales - a.netSales || b.orders - a.orders)[0];
  const dayName = (weekday: number) => longDays[weekday - 1] ?? '';
  const describe = (weekday: number, hour: number) => {
    const cell = cellOf(weekday, hour);
    return cell && cell.orders > 0
      ? t('adminSales.busiest.cell', {
          day: dayName(weekday),
          hours: hourWindow(hour),
          orders: orders(cell.orders),
          amount: amount(cell.netSales),
        })
      : t('adminSales.busiest.none', { day: dayName(weekday), hours: hourWindow(hour) });
  };

  return (
    <section className={styles.card} aria-labelledby="sales-busiest">
      <div className={styles.cardHead}>
        <div>
          <h2 id="sales-busiest" className={styles.cardTitle}>
            {t('adminSales.busiest.title')}
          </h2>
          <p className={styles.cardHint}>
            {peak
              ? t('adminSales.busiest.peak', {
                  day: dayName(peak.weekday),
                  hours: hourWindow(peak.hour),
                })
              : t('adminSales.busiest.hint')}
          </p>
        </div>
      </div>
      {columns.length === 0 ? (
        <p className={styles.empty}>{t('adminSales.busiest.empty')}</p>
      ) : (
        <>
          <div
            className={own.heat}
            style={{ gridTemplateColumns: `2.5rem repeat(${columns.length}, minmax(0, 1fr))` }}
            role="group"
            aria-label={t('adminSales.busiest.title')}
          >
            <span aria-hidden="true" />
            {columns.map((hour) => (
              <span key={hour} className={own.heatHour} aria-hidden="true">
                {hour % (columns.length > 12 ? 3 : 2) === 0 ? hourWindow(hour).split('–')[0] : ''}
              </span>
            ))}
            {days.map((day, i) => {
              const weekday = i + 1;
              return [
                <span key={`d${weekday}`} className={own.heatDay} aria-hidden="true">
                  {day}
                </span>,
                ...columns.map((hour) => {
                  const cell = cellOf(weekday, hour);
                  const level = cell && top > 0 ? cell.netSales / top : 0;
                  const on = picked?.weekday === weekday && picked.hour === hour;
                  return (
                    <button
                      key={`${weekday}-${hour}`}
                      type="button"
                      className={cx(own.heatCell, on && own.heatOn)}
                      style={{ ['--heat' as string]: String(Math.round(level * 100) / 100) }}
                      aria-label={describe(weekday, hour)}
                      aria-pressed={on}
                      onClick={() => setPicked(on ? null : { weekday, hour })}
                    />
                  );
                }),
              ];
            })}
          </div>
          <div className={own.heatFoot}>
            <span className={own.heatKey} aria-hidden="true">
              {t('adminSales.busiest.quiet')}
              <span className={own.heatScale} />
              {t('adminSales.busiest.busy')}
            </span>
            {picked && (
              <p className={own.heatPicked} role="status">
                {describe(picked.weekday, picked.hour)}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

/** Why orders were cancelled, by whom, what couldn't be made, and food wasted. */
export function CancellationsCard({ data, amount }: { data: SalesCancellations; amount: Amount }) {
  const t = useContent('common');
  const count = (n: number) => t.plural('adminSales.cancels.count', n);
  return (
    <section className={styles.card} aria-labelledby="sales-cancels">
      <div className={styles.cardHead}>
        <div>
          <h2 id="sales-cancels" className={styles.cardTitle}>
            {t('adminSales.cancels.title')}
          </h2>
          <p className={styles.cardHint}>
            {data.count > 0
              ? t('adminSales.cancels.summary', { count: data.count, amount: amount(data.value) })
              : t('adminSales.cancels.hint')}
          </p>
        </div>
      </div>
      {data.count === 0 && data.outOfStock.length === 0 ? (
        <p className={styles.empty}>{t('adminSales.cancels.empty')}</p>
      ) : (
        <div className={own.cancelParts}>
          {data.byReason.length > 0 && (
            <div>
              <h3 className={styles.subTitle}>{t('adminSales.cancels.byReason')}</h3>
              <MeterList
                label={t('adminSales.cancels.byReason')}
                compact
                rows={data.byReason.map((r) => ({
                  key: r.reason,
                  name: t(
                    `adminSales.cancels.reasons.${r.reason}` as 'adminSales.cancels.reasons.other',
                  ),
                  valueText: count(r.count),
                  share: shareOf(r.count, data.count),
                  detail: amount(r.value),
                }))}
              />
            </div>
          )}
          {data.byWho.length > 0 && (
            <div>
              <h3 className={styles.subTitle}>{t('adminSales.cancels.byWho')}</h3>
              <MeterList
                label={t('adminSales.cancels.byWho')}
                compact
                rows={data.byWho.map((w) => ({
                  key: `${w.who}-${w.name ?? ''}`,
                  name: w.who === 'staff' ? (w.name ?? '') : t(`adminSales.cancels.who.${w.who}`),
                  valueText: count(w.count),
                  share: shareOf(w.count, data.count),
                  detail: amount(w.value),
                }))}
              />
            </div>
          )}
          {data.outOfStock.length > 0 && (
            <div>
              <h3 className={styles.subTitle}>{t('adminSales.cancels.outOfStock')}</h3>
              <ul className={own.plainList}>
                {data.outOfStock.map((d) => (
                  <li key={d.name}>
                    <span>{d.name}</span>
                    <span>
                      {t('adminSales.cancels.dish', {
                        quantity: d.quantity,
                        amount: amount(d.value),
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.wastage !== undefined && data.wastage > 0 && (
            <p className={own.note}>
              {t('adminSales.cancels.wastage', { amount: amount(data.wastage) })}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Profit per dish (Inventory): the headline, the dishes by margin, those with no recipe. */
export function ProfitCard({ data, amount }: { data: SalesProfit; amount: Amount }) {
  const t = useContent('common');
  const [worstFirst, setWorstFirst] = useState(false);
  const dishes = worstFirst ? [...data.dishes].reverse() : data.dishes;
  const over = data.foodCostBp !== null && data.foodCostBp > data.targetBp;
  return (
    <section className={styles.card} aria-labelledby="sales-profit">
      <div className={styles.cardHead}>
        <div>
          <h2 id="sales-profit" className={styles.cardTitle}>
            {t('adminSales.profit.title')}
          </h2>
          <p className={styles.cardHint}>{t('adminSales.profit.hint')}</p>
        </div>
      </div>
      {data.dishes.length === 0 ? (
        <p className={styles.empty}>{t('adminSales.profit.empty')}</p>
      ) : (
        <>
          <dl className={own.figures}>
            <div>
              <dt>{t('adminSales.profit.sales')}</dt>
              <dd>{amount(data.sales)}</dd>
            </div>
            <div>
              <dt>{t('adminSales.profit.foodCost')}</dt>
              <dd>{amount(data.foodCost)}</dd>
            </div>
            <div>
              <dt>{t('adminSales.profit.margin')}</dt>
              <dd className={own.good}>{amount(data.margin)}</dd>
            </div>
            {data.foodCostBp !== null && (
              <div>
                <dt>{t('adminSales.profit.foodCostPct')}</dt>
                <dd className={over ? own.attention : own.good}>{percent(data.foodCostBp)}</dd>
                <span className={own.figureHint}>
                  {t('adminSales.profit.target', { percent: percent(data.targetBp) })} ·{' '}
                  {over ? t('adminSales.profit.overTarget') : t('adminSales.profit.withinTarget')}
                </span>
              </div>
            )}
          </dl>

          <div className={own.sortBar} role="radiogroup" aria-label={t('adminSales.profit.title')}>
            <Chip role="radio" pressed={!worstFirst} onClick={() => setWorstFirst(false)}>
              {t('adminSales.profit.best')}
            </Chip>
            <Chip role="radio" pressed={worstFirst} onClick={() => setWorstFirst(true)}>
              {t('adminSales.profit.worst')}
            </Chip>
          </div>
          <ul className={own.dishes}>
            {dishes.map((d) => (
              <li key={d.slug ?? d.name} className={own.dish}>
                <div className={own.dishMain}>
                  <span className={own.dishName}>{d.name}</span>
                  <span className={own.dishLine}>
                    {t('adminSales.profit.dishLine', {
                      sold:
                        d.costedQuantity < d.quantity
                          ? t('adminSales.profit.costedOf', {
                              costed: d.costedQuantity,
                              sold: d.quantity,
                            })
                          : String(d.quantity),
                      cost: amount(d.foodCost),
                      margin: amount(d.margin),
                    })}
                  </span>
                </div>
                <span
                  className={cx(
                    own.marginChip,
                    d.marginBp < 10_000 - data.targetBp && own.marginLow,
                  )}
                >
                  {percent(d.marginBp)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {(data.uncosted > 0 || data.wastage > 0) && (
        <p className={own.note}>
          {[
            data.uncosted > 0 ? t.plural('adminSales.profit.uncosted', data.uncosted) : '',
            data.wastage > 0
              ? t('adminSales.profit.wastage', { amount: amount(data.wastage) })
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      {data.noRecipe.length > 0 && (
        <div>
          <h3 className={styles.subTitle}>{t('adminSales.profit.noRecipe')}</h3>
          <p className={styles.cardHint}>{t('adminSales.profit.noRecipeHint')}</p>
          <ul className={own.plainList}>
            {data.noRecipe.map((d) => (
              <li key={d.slug ?? d.name}>
                <span>{d.name}</span>
                <span>{d.quantity}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
