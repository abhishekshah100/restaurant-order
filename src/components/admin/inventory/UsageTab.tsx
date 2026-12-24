'use client';

import { useState } from 'react';
import { useContent, useIngredients, useInventoryUsage } from '@/api/hooks';
import { Button } from '@/components/ui';
import { useAddressDays } from '@/hooks/useAddressDays';
import { cx } from '@/lib/cx';
import { RECORD_LIMITS, shiftDay, type DayRange } from '@/lib/dayRange';
import type { UsageRow } from '@/types/inventory';
import { DateRangeFilter } from '../DateRangeFilter';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useInventoryExport } from './useInventoryExport';
import { useInventoryText } from './useInventoryText';
import styles from './Inventory.module.css';
import { InfoTip } from './InfoTip';
import stock from './Stock.module.css';

const percent = (n: number | undefined) =>
  n === undefined ? '—' : `${(Math.round(n * 10) / 10).toFixed(1)}%`;

/** What each figure is, beside its label (an ⓘ). */
const USAGE_TIPS = {
  sales: 'sales',
  actual: 'actual',
  theoretical: 'theoretical',
  wastage: 'wastage',
  unexplained: 'missing',
  foodCostActual: 'foodCost',
  foodCostTheoretical: 'foodCostRecipes',
} as const;

/**
 * The usage report for some days: per item, what really went (stock at the start, plus what
 * came in, less what's left) against what recipes say went, what was recorded as waste, and what
 * nobody can explain; by category, and food cost against food sales (recipes and actual). Actual
 * usage is only right up to the last count, so the report says when that was.
 */
export function UsageTab({ today }: { today: string }) {
  const t = useContent('common');
  const { branch, can, clock } = useAdminWorkspace();
  const text = useInventoryText();
  const asked = useAddressDays(today, RECORD_LIMITS);
  const [picked, setRange] = useState<DayRange>();
  const range = picked ?? asked ?? { from: shiftDay(today, -29), to: today };
  const query = useInventoryUsage(branch.id, range);
  const categories = useIngredients(branch.id).data?.categories ?? [];
  const { download, busy } = useInventoryExport();
  const data = query.data;
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));

  return (
    <section className={styles.block} aria-label={t('adminInventory.tabs.usage')}>
      <div className={styles.filters}>
        <DateRangeFilter
          id="usage"
          range={range}
          today={today}
          limits={RECORD_LIMITS}
          onChange={setRange}
        />
        {can('inventory.manage', 'reports.view') && (
          <Button
            variant="secondary"
            iconStart="list"
            loading={busy === 'usage'}
            onClick={() => void download('usage', range, `Stock used ${range.from} to ${range.to}`)}
          >
            {t('adminInventory.export.csv')}
          </Button>
        )}
      </div>
      <p className={styles.muted}>{t('adminInventory.usage.hint')}</p>
      {query.isError ? (
        <div className={styles.card}>
          <p>{t('adminInventory.failed')}</p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            {t('adminInventory.retry')}
          </Button>
        </div>
      ) : !data ? (
        <p className={styles.muted} aria-busy="true">
          {t('adminInventory.loading')}
        </p>
      ) : (
        <>
          <p className={cx(styles.card, !data.countedAt && styles.low)} role="status">
            {data.countedAt
              ? t('adminInventory.usage.countedAt', { time: clock.dateTime(data.countedAt) })
              : t('adminInventory.usage.noCount')}
          </p>
          {data.total && (
            <ul className={styles.tiles} aria-label={t('adminInventory.usage.summary')}>
              {(
                [
                  { id: 'sales', value: text.value(data.sales ?? 0) },
                  { id: 'actual', value: text.value(data.total.actual) },
                  { id: 'theoretical', value: text.value(data.total.theoretical) },
                  { id: 'wastage', value: text.value(data.total.wastage) },
                  {
                    id: 'unexplained',
                    value:
                      data.total.unexplained > 0
                        ? text.value(data.total.unexplained)
                        : t('adminInventory.usage.allExplained'),
                  },
                  { id: 'foodCostActual', value: percent(data.foodCost?.actual) },
                  { id: 'foodCostTheoretical', value: percent(data.foodCost?.theoretical) },
                ] as const
              ).map((tile) => (
                <li
                  key={tile.id}
                  className={cx(
                    styles.tile,
                    tile.id === 'unexplained' &&
                      data.total &&
                      data.total.unexplained > 0 &&
                      styles.tileOut,
                  )}
                >
                  <span className={styles.muted}>
                    {t(`adminInventory.usage.tiles.${tile.id}`)}
                    <InfoTip label={t('adminInventory.tips.label')}>
                      {t(`adminInventory.tips.${USAGE_TIPS[tile.id]}`)}
                    </InfoTip>
                  </span>
                  <span className={styles.tileValue}>{tile.value}</span>
                </li>
              ))}
            </ul>
          )}
          {data.categories.some((c) => c.value) && (
            <section className={styles.card} aria-labelledby="usage-categories">
              <h2 id="usage-categories" className={styles.blockTitle}>
                {t('adminInventory.usage.byCategory')}
              </h2>
              <ul className={styles.list}>
                {data.categories
                  .filter((c) => c.value && (c.value.actual !== 0 || c.value.unexplained !== 0))
                  .map((c) => (
                    <li key={c.id ?? 'none'} className={styles.row}>
                      <span className={styles.rowMain}>
                        <span className={styles.rowName}>
                          {c.name || t('adminInventory.stock.noCategory')}
                        </span>
                        {c.value && (
                          <span className={styles.muted}>
                            {[
                              t('adminInventory.usage.used', {
                                amount: text.value(c.value.actual),
                              }),
                              t('adminInventory.usage.recipes', {
                                amount: text.value(c.value.theoretical),
                              }),
                            ].join(' · ')}
                          </span>
                        )}
                      </span>
                      {c.value && <Unexplained amount={c.value.unexplained} value />}
                    </li>
                  ))}
              </ul>
            </section>
          )}
          {data.rows.length === 0 ? (
            <p className={styles.card}>{t('adminInventory.usage.empty')}</p>
          ) : (
            <>
              {(() => {
                const off = data.rows.filter((r) => r.quantity.unexplained !== 0);
                const fine = data.rows.filter((r) => r.quantity.unexplained === 0);
                const item = (row: UsageRow) => (
                  <li key={row.ingredientId}>
                    <UsageItem
                      row={row}
                      category={row.categoryId ? nameOf.get(row.categoryId) : undefined}
                    />
                  </li>
                );
                return (
                  <>
                    {off.length > 0 && (
                      <section className={styles.block} aria-labelledby="usage-look">
                        <h2 id="usage-look" className={styles.blockTitle}>
                          {t.plural('adminInventory.usage.needsLook', off.length)}
                        </h2>
                        <p className={styles.muted}>{t('adminInventory.usage.missingHint')}</p>
                        <ul className={styles.list}>{off.map(item)}</ul>
                      </section>
                    )}
                    {fine.length > 0 &&
                      (off.length === 0 ? (
                        <ul className={styles.list} aria-label={t('adminInventory.usage.items')}>
                          {fine.map(item)}
                        </ul>
                      ) : (
                        <details className={stock.settings}>
                          <summary>
                            {t.plural('adminInventory.usage.restAddUp', fine.length)}
                          </summary>
                          <div className={stock.settingsBody}>
                            <ul className={styles.list}>{fine.map(item)}</ul>
                          </div>
                        </details>
                      ))}
                  </>
                );
              })()}
            </>
          )}
        </>
      )}
    </section>
  );
}

function UsageItem({ row, category }: { row: UsageRow; category?: string }) {
  const t = useContent('common');
  const text = useInventoryText();
  const q = row.quantity;
  const qty = (n: number) => text.quantity(n, row.unit);
  return (
    <div className={styles.row}>
      <span className={styles.rowMain}>
        <span className={styles.rowName}>{row.name}</span>
        <span className={styles.muted}>
          {[
            category,
            t('adminInventory.usage.used', { amount: qty(q.actual) }),
            t('adminInventory.usage.recipes', { amount: qty(q.theoretical) }),
            q.wastage ? t('adminInventory.usage.wasted', { amount: qty(q.wastage) }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span className={styles.muted}>
          {[
            t('adminInventory.usage.opening', { amount: qty(q.opening) }),
            t('adminInventory.usage.cameIn', { amount: qty(q.cameIn) }),
            t('adminInventory.usage.closing', { amount: qty(q.closing) }),
          ].join(' · ')}
        </span>
      </span>
      <span className={styles.rowSide}>
        <span
          className={cx(
            styles.quantity,
            q.unexplained > 0 ? styles.negative : q.unexplained < 0 && styles.positive,
          )}
        >
          {q.unexplained === 0
            ? t('adminInventory.usage.allExplained')
            : q.unexplained > 0
              ? t('adminInventory.usage.missing', { amount: qty(q.unexplained) })
              : t('adminInventory.usage.extra', { amount: qty(-q.unexplained) })}
        </span>
        {row.value && row.value.unexplained !== 0 && (
          <span className={styles.muted}>{text.value(Math.abs(row.value.unexplained))}</span>
        )}
      </span>
    </div>
  );
}

/** What doesn't add up, in value: missing (red) or more than expected. */
function Unexplained({ amount }: { amount: number; value: true }) {
  const t = useContent('common');
  const text = useInventoryText();
  return (
    <span className={styles.rowSide}>
      <span
        className={cx(
          styles.quantity,
          amount > 0 ? styles.negative : amount < 0 && styles.positive,
        )}
      >
        {amount === 0
          ? t('adminInventory.usage.allExplained')
          : amount > 0
            ? t('adminInventory.usage.missing', { amount: text.value(amount) })
            : t('adminInventory.usage.extra', { amount: text.value(-amount) })}
      </span>
    </span>
  );
}
