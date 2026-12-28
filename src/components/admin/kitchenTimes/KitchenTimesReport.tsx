'use client';

import type { CSSProperties } from 'react';
import type { KitchenReport } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { EmptyState, VegMark } from '@/components/ui';
import { cx } from '@/lib/cx';
import { dayCount, type DayRange } from '@/lib/dayRange';
import {
  KITCHEN_FIGURES,
  busiestHours,
  kitchenBuckets,
  kitchenFigure,
  kitchenHours,
  type KitchenFigure,
} from '@/lib/kitchenReport';
import { axisDay, changeOf, hourLabel, hourStep, hourWindow, shortDay } from '@/lib/salesReport';
import { ColumnChart } from '../sales/ColumnChart';
import { ChangeBadge } from '../sales/KpiTiles';
import { MeterList } from '../sales/MeterList';
import styles from '../sales/Sales.module.css';
import { useSpanBefore } from '../sales/useSpanBefore';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/** "18 min", "Under 1 min", or "–" without any. */
function useMinutes() {
  const t = useContent('common');
  return (minutes: number | null) =>
    minutes === null
      ? t('adminKitchenTimes.none')
      : minutes > 0 && minutes < 1
        ? t('adminKitchenTimes.underOne')
        : t('adminKitchenTimes.minutes', { count: Math.round(minutes) });
}

/** Kitchen times' sections, for the data in hand. */
export function KitchenTimesReport({
  data,
  onPick,
}: {
  data: KitchenReport;
  onPick: (range: DayRange) => void;
}) {
  const t = useContent('common');
  const { calendar } = useAdminWorkspace().clock;
  const minutes = useMinutes();
  const { totals } = data;
  const tickets = (count: number) => t.plural('adminKitchenTimes.tickets', count);
  const late = (count: number) => t('adminKitchenTimes.late', { count });
  const day = (key: string) => shortDay(key, calendar);

  if (totals.tickets === 0) {
    return (
      <EmptyState icon="flame" tone="neutral" title={t('adminKitchenTimes.empty.title')}>
        {t('adminKitchenTimes.empty.body')}
      </EmptyState>
    );
  }

  const { grain, buckets } = kitchenBuckets(data.days, calendar);
  const every = Math.max(1, Math.ceil(buckets.length / 8));
  const hours = kitchenHours(data.hours);
  const busiest = busiestHours(data.hours);
  const slowestStation = Math.max(0, ...data.stations.map((s) => s.averageReady ?? 0));
  const slowestDish = data.dishes[0]?.averageReady ?? 0;

  return (
    <>
      <Headline data={data} />

      {totals.unmarked > 0 && (
        <p className={styles.footnote}>
          {t.plural('adminKitchenTimes.unmarked', totals.unmarked, {
            total: tickets(totals.tickets),
          })}
        </p>
      )}

      {buckets.length > 1 && (
        <section className={styles.card} aria-labelledby="kitchen-days">
          <div className={styles.cardHead}>
            <div>
              <h2 id="kitchen-days" className={styles.cardTitle}>
                {t(`adminKitchenTimes.days.title.${grain}`)}
              </h2>
              <p className={styles.cardHint}>{t(`adminKitchenTimes.days.hint.${grain}`)}</p>
            </div>
          </div>
          <ColumnChart
            caption={t(`adminKitchenTimes.days.title.${grain}`)}
            tableHeads={[
              t('adminSales.table.when'),
              t('adminKitchenTimes.table.ready'),
              t('adminKitchenTimes.table.tickets'),
            ]}
            formatTick={(value) => String(value)}
            columns={buckets.map((b, i) => ({
              key: `${b.from}_${b.to}`,
              value: b.averageReady ?? 0,
              axis: i % every === 0 ? axisDay(b.from, grain, i === 0, calendar) : '',
              title:
                b.from === b.to
                  ? day(b.from)
                  : t('adminSales.trend.range', { from: day(b.from), to: day(b.to) }),
              valueText: minutes(b.averageReady),
              detail: `${tickets(b.tickets)} · ${late(b.late)}`,
            }))}
            onPick={(key) => {
              const [from = '', to = ''] = key.split('_');
              onPick({ from, to });
            }}
            pickLabel={() => t(`adminSales.trend.pick.${grain}`)}
          />
        </section>
      )}

      <div className={styles.grid}>
        <section className={styles.card} aria-labelledby="kitchen-hours">
          <div className={styles.cardHead}>
            <div>
              <h2 id="kitchen-hours" className={styles.cardTitle}>
                {t('adminKitchenTimes.hours.title')}
              </h2>
              <p className={styles.cardHint}>
                {t('adminKitchenTimes.hours.hint', {
                  hours:
                    busiest.length > 1
                      ? t('adminSales.hours.and', {
                          first: hourWindow(busiest[0] ?? 0),
                          second: hourWindow(busiest[1] ?? 0),
                        })
                      : hourWindow(busiest[0] ?? 0),
                })}
              </p>
            </div>
          </div>
          <ColumnChart
            height={150}
            emphasis
            caption={t('adminKitchenTimes.hours.title')}
            tableHeads={[
              t('adminSales.table.when'),
              t('adminKitchenTimes.table.tickets'),
              t('adminKitchenTimes.table.ready'),
            ]}
            formatTick={(value) => (Number.isInteger(value) ? String(value) : '')}
            columns={hours.map((h) => ({
              key: String(h.hour),
              value: h.tickets,
              axis: h.hour % hourStep(hours.length) === 0 ? hourLabel(h.hour) : '',
              title: hourWindow(h.hour),
              valueText: tickets(h.tickets),
              detail: `${t('adminKitchenTimes.average', { minutes: minutes(h.averageReady) })} · ${late(h.late)}`,
              highlight: busiest.includes(h.hour),
            }))}
          />
        </section>

        {data.stations.length > 0 && data.station === null && (
          <section className={styles.card} aria-labelledby="kitchen-stations">
            <div className={styles.cardHead}>
              <div>
                <h2 id="kitchen-stations" className={styles.cardTitle}>
                  {t('adminKitchenTimes.stations.title')}
                </h2>
                <p className={styles.cardHint}>{t('adminKitchenTimes.stations.hint')}</p>
              </div>
            </div>
            <MeterList
              label={t('adminKitchenTimes.stations.title')}
              rows={data.stations.map((s) => ({
                key: s.id,
                name: s.name,
                valueText: minutes(s.averageReady),
                share: slowestStation > 0 ? ((s.averageReady ?? 0) / slowestStation) * 100 : 0,
                detail: tickets(s.tickets),
                ...(s.late > 0 ? { note: late(s.late) } : {}),
                quiet: s.tickets === 0,
              }))}
            />
          </section>
        )}
      </div>

      <section className={styles.card} aria-labelledby="kitchen-dishes">
        <div className={styles.cardHead}>
          <div>
            <h2 id="kitchen-dishes" className={styles.cardTitle}>
              {t('adminKitchenTimes.dishes.title')}
            </h2>
            <p className={styles.cardHint}>{t('adminKitchenTimes.dishes.hint')}</p>
          </div>
        </div>
        {data.dishes.length === 0 ? (
          <p className={styles.empty}>{t('adminKitchenTimes.dishes.empty')}</p>
        ) : (
          <ol className={styles.ranking}>
            {data.dishes.map((d, i) => (
              <li key={d.slug ?? `name:${d.name}`} className={styles.rankRow}>
                <span className={cx(styles.rank, i === 0 && styles.rankFirst)} aria-hidden="true">
                  {i + 1}
                </span>
                <span className={styles.rankMain}>
                  <span className={styles.rankName}>
                    <VegMark veg={d.veg} />
                    <span className={styles.rankDish}>{d.name}</span>
                  </span>
                  <span className={styles.track} aria-hidden="true">
                    <span
                      className={styles.fill}
                      style={{
                        width: `${slowestDish > 0 ? (d.averageReady / slowestDish) * 100 : 0}%`,
                      }}
                    />
                  </span>
                  <span className={styles.rankCategory}>
                    {[tickets(d.tickets), ...(d.late > 0 ? [late(d.late)] : [])].join(' · ')}
                  </span>
                </span>
                <span className={styles.rankFigures}>
                  <strong>{minutes(d.averageReady)}</strong>
                  <span>
                    {d.menuMinutes === null
                      ? t('adminKitchenTimes.dishes.noMenuTime')
                      : t('adminKitchenTimes.dishes.menuTime', {
                          minutes: minutes(d.menuMinutes),
                        })}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className={styles.footnote}>
        {[
          ...(totals.open > 0 ? [t.plural('adminKitchenTimes.open', totals.open)] : []),
          ...(totals.cancelled > 0
            ? [t.plural('adminKitchenTimes.cancelled', totals.cancelled)]
            : []),
          t('adminKitchenTimes.counted'),
        ].join(' ')}
      </p>
    </>
  );
}

/**
 * The headline: each figure, how it moved against the span before (less time is better), and a
 * line saying what it counts. Late tickets say the share before in words: a percent of a percent
 * would mislead.
 */
function Headline({ data }: { data: KitchenReport }) {
  const t = useContent('common');
  const minutes = useMinutes();
  const { totals, before } = data;
  const compared = data.previous.from <= data.previous.to;
  const spanBefore = useSpanBefore();
  const span = compared ? spanBefore.previous(dayCount(data.previous), data.previous.upTo) : '';
  const text = (key: KitchenFigure, value: number | null) =>
    key === 'tickets'
      ? String(value ?? 0)
      : key === 'late'
        ? value === null
          ? t('adminKitchenTimes.none')
          : t('adminKitchenTimes.percent', { count: value })
        : minutes(value);
  const hint = (key: KitchenFigure) =>
    key === 'ready' && totals.nineInTen !== null
      ? t('adminKitchenTimes.kpi.ready.nineInTen', { minutes: minutes(totals.nineInTen) })
      : key === 'late' && totals.averageLate !== null
        ? t('adminKitchenTimes.kpi.late.by', {
            late: totals.late,
            timed: totals.timed,
            minutes: minutes(totals.averageLate),
          })
        : key === 'tickets'
          ? t.plural('adminKitchenTimes.kpi.tickets.items', totals.items)
          : t(`adminKitchenTimes.kpi.${key}.hint`);
  return (
    <section className={styles.kpis} aria-label={t('adminKitchenTimes.kpi.label')}>
      {KITCHEN_FIGURES.map((key) => {
        const now = kitchenFigure(totals, key);
        const then = kitchenFigure(before, key);
        const figure = text(key, now);
        const known = then !== null && (key !== 'tickets' || then > 0);
        return (
          <article key={key} className={cx(styles.kpi, key === 'ready' && styles.kpiLead)}>
            <h2 className={styles.kpiLabel}>{t(`adminKitchenTimes.kpi.${key}.label`)}</h2>
            <p
              className={styles.kpiValue}
              style={{ '--chars': Math.max(figure.length, 6) } as CSSProperties}
            >
              {figure}
            </p>
            {compared && (
              <p className={styles.kpiChange}>
                {known && now !== null && key !== 'late' && (
                  // Alike as shown ("5 min" both): the same, not "4% up".
                  <ChangeBadge
                    change={
                      text(key, then) === figure
                        ? changeOf(now, now)
                        : changeOf(now, then, key === 'tickets')
                    }
                  />
                )}
                <span className={styles.kpiBefore}>
                  {known
                    ? t('adminSales.kpi.vs', { value: text(key, then), span })
                    : t('adminKitchenTimes.kpi.nothingBefore', { span })}
                </span>
              </p>
            )}
            <p className={styles.kpiHint}>{hint(key)}</p>
          </article>
        );
      })}
    </section>
  );
}
