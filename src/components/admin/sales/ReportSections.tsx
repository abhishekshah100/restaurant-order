'use client';

import type { SalesReport } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { hasFeature } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import { dayCount, type DayRange } from '@/lib/dayRange';
import { numberLocale } from '@/lib/money';
import {
  axisDay,
  bestAndQuietest,
  compactAmount,
  grainOf,
  dayParts,
  hourLabel,
  hourStep,
  hourWindow,
  openHours,
  peakHours,
  shareOf,
  shortDay,
  trendBuckets,
  type TrendBucket,
} from '@/lib/salesReport';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { AverageKey, ColumnChart } from './ColumnChart';
import { DishRanking } from './DishRanking';
import { KpiTiles } from './KpiTiles';
import { MoneyStatement } from './MoneyStatement';
import { MeterList } from './MeterList';
import { BusiestTimes, CancellationsCard, ProfitCard, StaffPerformance } from './SalesInsights';
import styles from './Sales.module.css';
import { useSpanBefore } from './useSpanBefore';

/** The report's sections, for the data in hand. */
export function Report({
  data,
  onPick,
  amount,
}: {
  data: SalesReport;
  onPick: (range: DayRange) => void;
  amount: (value: number) => string;
}) {
  const t = useContent('common');
  const { region, branch, clock } = useAdminWorkspace();
  const { calendar } = clock;
  const { methodName } = usePaymentText();
  // The basic report (no advanced sales report in the package): the totals, the money, the
  // dishes; no charts, ways of ordering or categories (the server sends none of them).
  const advanced = hasFeature(branch, 'salesAdvanced');
  const locale = numberLocale(region);
  const tick = (value: number) => compactAmount(value, locale, region.currency.symbol);
  const orders = (count: number) => t.plural('adminSales.orders', count);
  // Days in the branch's calendar alone (Settings › Branch details › Dates shown in).
  const day = (key: string) => shortDay(key, calendar);

  const span = useSpanBefore().previous(dayCount(data), data.previous.upTo);
  const grain = grainOf(dayCount(data));
  const buckets = trendBuckets(data.days, grain, calendar);
  const bucketTitle = (b: TrendBucket) =>
    b.from === b.to
      ? day(b.from)
      : t('adminSales.trend.range', { from: day(b.from), to: day(b.to) });
  const withSales = buckets.filter((b) => b.orders > 0);
  const average =
    withSales.length > 1
      ? withSales.reduce((sum, b) => sum + b.netSales, 0) / buckets.length
      : undefined;
  const extremes = grain === 'day' ? bestAndQuietest(data.days) : null;

  const hours = openHours(data.hours);
  const peaks = peakHours(data.hours);
  const peakKeys = new Set(peaks.map((h) => h.hour));
  const [first, second] = peaks;

  const modesTotal = data.byMode.reduce((sum, m) => sum + m.netSales, 0);
  const received = data.byMethod.reduce((sum, m) => sum + m.amount, 0);

  return (
    <>
      <KpiTiles
        span={span}
        totals={data.totals}
        before={data.before}
        amount={amount}
        trend={buckets.map((b) => b.netSales)}
        quiet={[
          ...(hasFeature(branch, 'discounts') || hasFeature(branch, 'offers')
            ? []
            : (['discounts'] as const)),
          ...(hasFeature(branch, 'refunds') ? [] : (['refunds'] as const)),
        ]}
      />

      {advanced && (
        <section className={cx(styles.card, styles.trendCard)} aria-labelledby="sales-trend">
          <div className={styles.cardHead}>
            <div>
              <h2 id="sales-trend" className={styles.cardTitle}>
                {t(`adminSales.trend.title.${grain}`)}
              </h2>
              <p className={styles.cardHint}>{t(`adminSales.trend.hint.${grain}`)}</p>
              {average !== undefined && data.totals.orders > 0 && (
                <AverageKey
                  label={`${t('adminSales.trend.average', { amount: amount(Math.round(average)) })} ${t(`adminSales.trend.averageHint.${grain}`)}`}
                />
              )}
            </div>
            {extremes && (
              <dl className={styles.extremes}>
                <div>
                  <dt>{t('adminSales.trend.best')}</dt>
                  <dd>
                    <strong>{amount(extremes.best.netSales)}</strong>
                    <span>{day(extremes.best.day)}</span>
                  </dd>
                </div>
                <div>
                  <dt>{t('adminSales.trend.quiet')}</dt>
                  <dd>
                    <strong>{amount(extremes.quiet.netSales)}</strong>
                    <span>{day(extremes.quiet.day)}</span>
                  </dd>
                </div>
              </dl>
            )}
          </div>
          {data.totals.orders === 0 ? (
            <p className={styles.empty}>{t('adminSales.trend.empty')}</p>
          ) : (
            <ColumnChart
              caption={t(`adminSales.trend.title.${grain}`)}
              tableHeads={[
                t('adminSales.table.when'),
                t('adminSales.table.netSales'),
                t('adminSales.table.orders'),
              ]}
              formatTick={tick}
              average={average !== undefined ? { value: average } : undefined}
              columns={buckets.map((b, i) => ({
                key: `${b.from}_${b.to}`,
                value: b.netSales,
                axis: axisLabel(b, i, buckets.length, grain, calendar),
                title: bucketTitle(b),
                valueText: amount(b.netSales),
                detail: orders(b.orders),
              }))}
              onPick={(key) => {
                const [from = '', to = ''] = key.split('_');
                onPick({ from, to });
              }}
              pickLabel={() => t(`adminSales.trend.pick.${grain}`)}
            />
          )}
        </section>
      )}

      <div className={styles.grid} data-pdf-split="">
        {advanced && (
          <>
            <section className={styles.card} aria-labelledby="sales-hours">
              <div className={styles.cardHead}>
                <div>
                  <h2 id="sales-hours" className={styles.cardTitle}>
                    {t('adminSales.hours.title')}
                  </h2>
                  <p className={styles.cardHint}>
                    {first
                      ? t('adminSales.hours.peak', {
                          hours: second
                            ? t('adminSales.hours.and', {
                                first: hourWindow(first.hour),
                                second: hourWindow(second.hour),
                              })
                            : hourWindow(first.hour),
                        })
                      : t('adminSales.hours.hint')}
                  </p>
                </div>
              </div>
              {hours.length === 0 ? (
                <p className={styles.empty}>{t('adminSales.hours.empty')}</p>
              ) : (
                <ColumnChart
                  height={150}
                  emphasis
                  caption={t('adminSales.hours.title')}
                  tableHeads={[
                    t('adminSales.table.when'),
                    t('adminSales.table.netSales'),
                    t('adminSales.table.orders'),
                  ]}
                  formatTick={tick}
                  columns={hours.map((h) => ({
                    key: String(h.hour),
                    value: h.netSales,
                    axis: h.hour % hourStep(hours.length) === 0 ? hourLabel(h.hour) : '',
                    title: hourWindow(h.hour),
                    valueText: amount(h.netSales),
                    detail: orders(h.orders),
                    highlight: peakKeys.has(h.hour),
                  }))}
                />
              )}
              {hours.length > 0 && (
                <div className={styles.dayParts}>
                  <h3 className={styles.subTitle}>{t('adminSales.hours.parts.title')}</h3>
                  <MeterList
                    label={t('adminSales.hours.parts.title')}
                    compact
                    rows={dayParts(data.hours).map((part) => {
                      const share = shareOf(part.netSales, data.totals.netSales);
                      return {
                        key: part.key,
                        name: t(`adminSales.hours.parts.${part.key}`),
                        valueText: amount(part.netSales),
                        share,
                        detail: `${hourWindowSpan(part.from, part.to)} · ${t('adminSales.share', { percent: share })}`,
                        quiet: part.orders === 0,
                      };
                    })}
                  />
                </div>
              )}
            </section>

            <section className={styles.card} aria-labelledby="sales-modes">
              <div className={styles.cardHead}>
                <div>
                  <h2 id="sales-modes" className={styles.cardTitle}>
                    {t('adminSales.modes.title')}
                  </h2>
                  <p className={styles.cardHint}>{t('adminSales.modes.hint')}</p>
                </div>
              </div>
              <MeterList
                label={t('adminSales.modes.title')}
                rows={[...data.byMode]
                  .filter((m) => m.orders > 0 || data.totals.orders === 0)
                  .sort((a, b) => b.netSales - a.netSales)
                  .map((m) => {
                    const share = shareOf(m.netSales, modesTotal);
                    return {
                      key: m.mode,
                      name: t(`adminSales.modes.${m.mode}`),
                      valueText: amount(m.netSales),
                      share,
                      detail: `${orders(m.orders)} · ${t('adminSales.share', { percent: share })}`,
                    };
                  })}
              />
            </section>
          </>
        )}

        <section className={styles.card} aria-labelledby="sales-methods">
          <div className={styles.cardHead}>
            <div>
              <h2 id="sales-methods" className={styles.cardTitle}>
                {t('adminSales.methods.title')}
              </h2>
              <p className={styles.cardHint}>{t('adminSales.methods.hint')}</p>
            </div>
          </div>
          {data.byMethod.length === 0 ? (
            <p className={styles.empty}>{t('adminSales.methods.empty')}</p>
          ) : (
            <MeterList
              label={t('adminSales.methods.title')}
              rows={data.byMethod.map((m) => {
                const share = shareOf(m.amount, received);
                return {
                  key: `${m.method}-${m.channel}`,
                  name: methodName(m.method),
                  valueText: amount(m.amount),
                  share,
                  detail: `${t.plural('adminSales.methods.payments', m.count)} · ${t('adminSales.share', { percent: share })}`,
                  ...(m.refunds > 0
                    ? { note: t('adminSales.methods.refunded', { amount: amount(m.refunds) }) }
                    : {}),
                };
              })}
            />
          )}
        </section>
      </div>

      <div className={styles.split} data-pdf-split="">
        <DishRanking dishes={data.dishes} slow={data.slowDishes} amount={amount} />
        {advanced && (
          <section className={styles.card} aria-labelledby="sales-categories">
            <div className={styles.cardHead}>
              <div>
                <h2 id="sales-categories" className={styles.cardTitle}>
                  {t('adminSales.categories.title')}
                </h2>
                <p className={styles.cardHint}>{t('adminSales.categories.hint')}</p>
              </div>
            </div>
            {data.categories.length === 0 ? (
              <p className={styles.empty}>{t('adminSales.categories.empty')}</p>
            ) : (
              <MeterList
                label={t('adminSales.categories.title')}
                rows={data.categories.map((c) => {
                  const share = shareOf(c.sales, data.totals.itemSales);
                  return {
                    key: c.name ?? 'removed',
                    name: c.name ?? t('adminSales.categories.removed'),
                    valueText: amount(c.sales),
                    share,
                    detail: `${t.plural('adminSales.dishes.sold', c.quantity)} · ${t.plural('adminSales.categories.dishes', c.dishes)} · ${t('adminSales.share', { percent: share })}`,
                  };
                })}
              />
            )}
          </section>
        )}
      </div>

      {advanced && data.staff && <StaffPerformance staff={data.staff} amount={amount} />}

      {advanced && (data.heatmap || data.cancellations) && (
        <div className={styles.grid} data-pdf-split="">
          {data.heatmap && <BusiestTimes heatmap={data.heatmap} amount={amount} orders={orders} />}
          {data.cancellations && <CancellationsCard data={data.cancellations} amount={amount} />}
        </div>
      )}

      {advanced && data.profit && <ProfitCard data={data.profit} amount={amount} />}

      <MoneyStatement
        money={data.money}
        staffRefunds={data.totals.refunds}
        range={{ from: data.from, to: data.to }}
      />

      {data.cancelled.orders > 0 && (
        <p className={styles.footnote}>
          {t('adminSales.cancelled', {
            orders: orders(data.cancelled.orders),
            amount: amount(data.cancelled.billed),
          })}
        </p>
      )}
    </>
  );
}

/** "6–11 AM", "10 PM–6 AM": a part of the day, as staff say it. */
function hourWindowSpan(from: number, to: number) {
  const [fromNum, fromHalf] = hourLabel(from).split(' ');
  const [toNum, toHalf] = hourLabel(to).split(' ');
  return fromHalf === toHalf
    ? `${fromNum}–${toNum} ${toHalf}`
    : `${fromNum} ${fromHalf}–${toNum} ${toHalf}`;
}

/** At most about eight labels under the columns, so they never crowd (on a phone either). */
function axisLabel(
  b: TrendBucket,
  index: number,
  count: number,
  grain: 'day' | 'week' | 'month',
  calendar: 'ad' | 'bs',
) {
  const every = Math.max(1, Math.ceil(count / 8));
  return index % every === 0 ? axisDay(b.from, grain, index === 0, calendar) : '';
}

/** While the first report loads: the page's shape, quietly. */
export function ReportSkeleton() {
  return (
    <div className={styles.skeleton} aria-busy="true">
      <div className={styles.skeletonKpis}>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className={styles.skeletonBlock} />
        ))}
      </div>
      <span className={cx(styles.skeletonBlock, styles.skeletonChart)} />
    </div>
  );
}
