'use client';

import Link from 'next/link';
import { useId, type CSSProperties } from 'react';
import type { FoodBasis, ProfitLossReport as Report } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Chip, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { DayRange } from '@/lib/dayRange';
import {
  foodCompares,
  periodName,
  profitChecks,
  profitLines,
  type ProfitCheck,
  type ProfitLine,
} from '@/lib/profitLoss';
import { changeOf } from '@/lib/salesReport';
import { ChangeBadge } from '../sales/KpiTiles';
import sales from '../sales/Sales.module.css';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ProfitLoss.module.css';
import { useProfitLossText } from './useProfitLossText';

/** The months these days are compared with. */
export interface Compared {
  days: DayRange;
  /** "the month before", "the 3 months before". */
  span: string;
  /** Null while it loads: its places are kept, so nothing jumps. */
  data: Report | null;
}

interface SectionProps {
  data: Report;
  /** Null: these days compare with none. */
  compared: Compared | null;
  /** Printed or a PDF: nothing to tap. */
  paper?: boolean;
}

/**
 * Profit & loss for the days in hand: the headline figures, what to check before trusting them,
 * how food is counted, and the statement line by line. On paper it's one column, the statement
 * right after the figures.
 */
export function ProfitLossReport({
  onBasis,
  ...props
}: SectionProps & { onBasis?: (basis: FoodBasis) => void }) {
  const { food } = props.data;
  if (props.paper) {
    return (
      <>
        <Tiles {...props} />
        <div className={styles.paper} data-pdf-split="">
          <Statement {...props} />
          <Checks {...props} />
          {food && <Basis food={food} />}
        </div>
      </>
    );
  }
  return (
    <>
      <Tiles {...props} />
      <div className={styles.report}>
        <div className={styles.columns}>
          <div className={styles.side}>
            <Checks {...props} />
            {food && <Basis food={food} onBasis={onBasis} />}
          </div>
          <Statement {...props} />
        </div>
      </div>
    </>
  );
}

/* ---------- Headline ---------- */

const TILES = ['netProfit', 'incomeTotal', 'foodTotal', 'runningTotal'] as const;

/**
 * What's left first, then what it's made of, each against the months before. They're the
 * statement's own lines, so the two always say the same; costs read without their minus.
 */
function Tiles({ data, compared, paper }: SectionProps) {
  const t = useContent('common');
  const text = useProfitLossText(data);
  const lines = profitLines(data, compared?.data);

  const hint = (key: (typeof TILES)[number]) => {
    switch (key) {
      case 'netProfit':
        if (data.netProfit !== null) return t('adminProfitLoss.kpi.netHint');
        return t(
          `adminProfitLoss.kpi.noFigureHint.${data.missing.length > 1 ? 'both' : (data.missing[0] ?? 'both')}`,
        );
      case 'incomeTotal':
        return t('adminProfitLoss.kpi.incomeHint', { tax: text.tax });
      case 'foodTotal':
        return t(`adminProfitLoss.kpi.foodHint.${data.food?.basis ?? 'bought'}`);
      case 'runningTotal':
        return t('adminProfitLoss.kpi.runningHint');
    }
  };

  return (
    <section
      className={paper ? styles.paperTiles : sales.kpis}
      aria-label={t('adminSales.kpi.label')}
    >
      {TILES.map((key) => {
        const line = lines.find((l) => l.key === key);
        if (!line) return null;
        const cost = key === 'foodTotal' || key === 'runningTotal';
        const own = (value: number | null) => (value === null || !cost ? value : 0 - value);
        const value = own(line.now);
        const before = own(line.before);
        const figure = value === null ? text.none(line) : text.amount(value);
        return (
          <article
            key={key}
            className={cx(sales.kpi, key === 'netProfit' && !paper && sales.kpiLead)}
          >
            <h2 className={sales.kpiLabel}>{text.line(line)}</h2>
            {/* Its length sizes it to fit the tile on one line (Sales.module.css › .kpiValue). */}
            <p
              className={cx(
                sales.kpiValue,
                value === null && styles.none,
                key === 'netProfit' && value !== null && value < 0 && styles.loss,
              )}
              style={{ '--chars': Math.max(figure.length, 6) } as CSSProperties}
            >
              {figure}
            </p>
            {line.share !== null && key !== 'incomeTotal' && (
              <p className={styles.share}>
                {t('adminProfitLoss.kpi.share', { percent: text.percent(line.share) })}
              </p>
            )}
            {compared && value !== null && (
              <p className={sales.kpiChange}>
                {/* A percentage only between two amounts above zero: "150% down" says little of a loss. */}
                {value > 0 && before !== null && before > 0 && (
                  <ChangeBadge
                    change={{
                      ...changeOf(value, before),
                      // A cost that rose may only mean more was sold: neither good nor bad.
                      ...(cost ? { tone: 'neutral' as const } : {}),
                    }}
                  />
                )}
                {/* On paper the statement's column says it. */}
                <span className={cx(sales.kpiBefore, paper && styles.gone)}>
                  {compared.data === null
                    ? '…'
                    : before
                      ? t('adminSales.kpi.vs', {
                          value: text.amount(before),
                          span: compared.span,
                        })
                      : t('adminSales.kpi.nothingBefore', { span: compared.span })}
                </span>
              </p>
            )}
            {!paper && <p className={sales.kpiHint}>{hint(key)}</p>}
          </article>
        );
      })}
    </section>
  );
}

/* ---------- The statement ---------- */

/**
 * Income to its total, food cost to gross profit, running costs to what's left: each line with
 * its share of the income and the months before. A line opens the page it comes from, for the
 * same days, where the staff member may open it. On a narrow screen the share and the months
 * before go on a second, smaller line, so nothing scrolls sideways.
 */
function Statement({ data, compared, paper }: SectionProps) {
  const t = useContent('common');
  const title = useId();
  const { calendar } = useAdminWorkspace().clock;
  const text = useProfitLossText(data);
  const before = compared?.data ?? null;
  const lines = profitLines(data, before);
  const amount = text.column(lines.flatMap((line) => [line.now, line.before]));
  const sources = new Map(paper ? [] : lines.map((line) => [line.id, text.lineSource(line)]));
  const linked = [...sources.values()].some(Boolean);

  const label = (line: ProfitLine) => {
    const words = text.line(line);
    const source = sources.get(line.id);
    return (
      <>
        {source ? (
          <Link
            href={source.href}
            className={styles.source}
            aria-label={`${words}. ${t('adminProfitLoss.statement.open', { page: source.page })}`}
          >
            {words}
            <Icon name="chev" size="xs" />
          </Link>
        ) : (
          words
        )}
        {line.key === 'foodTotal' && data.food && (
          <span className={sales.rowHint}>
            {t(`adminProfitLoss.statement.countedAs.${data.food.basis}`)}
          </span>
        )}
      </>
    );
  };

  const notes = [
    t('adminProfitLoss.statement.footer'),
    data.taxClaimed && t('adminProfitLoss.statement.taxClaimed', { tax: text.tax }),
    !data.food && t('adminProfitLoss.statement.noStock'),
    compared &&
      before &&
      !foodCompares(data, before) &&
      t('adminProfitLoss.statement.notCompared', { period: periodName(compared.days, calendar) }),
  ].filter((note) => typeof note === 'string');

  // The roles say it's a table where a narrow screen lays its rows out as blocks.
  return (
    <section
      className={cx(sales.card, paper && styles.breaks)}
      aria-labelledby={title}
      data-pdf-rows=""
    >
      <div>
        <h2 id={title} className={sales.cardTitle}>
          {t('adminProfitLoss.statement.title')}
        </h2>
        <p className={sales.cardHint}>
          {t('adminProfitLoss.statement.hint')}
          {linked && ` ${t('adminProfitLoss.statement.tap')}`}
        </p>
      </div>
      <div className={styles.frame}>
        <table className={styles.statement} role="table" aria-labelledby={title}>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">
                {t('adminProfitLoss.statement.line')}
              </th>
              <th scope="col" role="columnheader" className={styles.now}>
                {periodName(data, calendar)}
              </th>
              <th scope="col" role="columnheader" className={styles.of}>
                {t('adminProfitLoss.statement.share')}
              </th>
              {compared && (
                <th scope="col" role="columnheader" className={styles.before}>
                  {periodName(compared.days, calendar)}
                </th>
              )}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {lines.map((line) => (
              <tr
                key={line.id}
                role="row"
                className={cx(line.kind !== 'line' && styles[line.kind])}
              >
                <th scope="row" role="rowheader">
                  {label(line)}
                </th>
                <td
                  role="cell"
                  className={cx(
                    styles.now,
                    line.now === null && styles.unknown,
                    line.kind === 'result' && (line.now ?? 0) < 0 && styles.loss,
                  )}
                >
                  {line.now === null ? text.none(line) : amount(line.now)}
                </td>
                <td role="cell" className={styles.of}>
                  {line.share !== null && text.percent(line.share)}
                </td>
                {compared && (
                  <td role="cell" className={styles.before}>
                    {before === null
                      ? '…'
                      : line.before === null
                        ? t('adminProfitLoss.statement.unknown')
                        : amount(line.before)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notes.map((note) => (
        <p key={note} className={sales.statementNote}>
          {note}
        </p>
      ))}
    </section>
  );
}

/* ---------- Check these first ---------- */

/** What may be left out of the figures; the rest are facts to know. */
const GAPS: ReadonlySet<ProfitCheck['key']> = new Set([
  'noFood',
  'noRunning',
  'onlyDrawer',
  'absent',
  'lowFood',
  'unpriced',
  'noRecipe',
  'noCost',
]);

/** What could make the figures wrong, each with the page that puts it right. */
function Checks({ data, compared, paper }: SectionProps) {
  const t = useContent('common');
  const title = useId();
  const { calendar } = useAdminWorkspace().clock;
  const text = useProfitLossText(data);
  const checks = profitChecks(data, compared?.data);
  const none = checks.length === 0;
  return (
    <section className={sales.card} aria-labelledby={title}>
      <div>
        <h2 id={title} className={sales.cardTitle}>
          {t(`adminProfitLoss.checks.${none ? 'none' : 'title'}`)}
        </h2>
        <p className={sales.cardHint}>
          {t(`adminProfitLoss.checks.${none ? 'noneHint' : 'hint'}`)}
        </p>
      </div>
      {!none && (
        <ul className={styles.checks}>
          {checks.map((check) => {
            const {
              title: what,
              body,
              source,
            } = text.check(
              check,
              data.food?.basis ?? 'bought',
              compared ? periodName(compared.days, calendar) : '',
            );
            const gap = GAPS.has(check.key);
            return (
              <li key={check.key} className={cx(styles.check, gap && styles.gap)}>
                {/* The PDF can't draw the icons (masks): a dot there. */}
                {paper ? (
                  <span className={styles.dot} />
                ) : (
                  <Icon name={gap ? 'alert' : 'info'} size="sm" />
                )}
                <div>
                  <h3>{what}</h3>
                  <p>{body}</p>
                  {source && !paper && (
                    <Link href={source.href} className={styles.fix}>
                      {t('adminProfitLoss.checks.open', { page: source.page })}
                      <Icon name="chev" size="xs" />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------- How food is counted ---------- */

const BASES = ['used', 'bought'] as const;

/** Which way food is counted, why, and the other way one tap away (not on paper). */
function Basis({
  food,
  onBasis,
}: {
  food: NonNullable<Report['food']>;
  onBasis?: (basis: FoodBasis) => void;
}) {
  const t = useContent('common');
  const title = useId();
  const { basis, suggested, recipeCoverBp } = food;
  // Rounded down: 94.9% isn't yet the 95% it takes.
  const cover = recipeCoverBp === null ? null : Math.floor(recipeCoverBp / 100);
  const why =
    basis === 'bought' && suggested === 'used'
      ? t('adminProfitLoss.basis.usedBetter')
      : suggested === 'bought' && cover !== null
        ? t(`adminProfitLoss.basis.${basis === 'used' ? 'usedShort' : 'cover'}`, { percent: cover })
        : null;
  return (
    <section className={sales.card} aria-labelledby={title}>
      <h2 id={title} className={sales.cardTitle}>
        {t('adminProfitLoss.basis.title')}
      </h2>
      {onBasis ? (
        <div className={styles.bases} role="group" aria-labelledby={title}>
          {BASES.map((b) => (
            <Chip key={b} pressed={basis === b} onClick={() => onBasis(b)}>
              {t(`adminProfitLoss.basis.${b}`)}
            </Chip>
          ))}
        </div>
      ) : (
        <p className={styles.chosen}>{t(`adminProfitLoss.basis.${basis}`)}</p>
      )}
      <p className={styles.about}>{t(`adminProfitLoss.basis.about.${basis}`)}</p>
      {why && <p className={styles.about}>{why}</p>}
    </section>
  );
}
