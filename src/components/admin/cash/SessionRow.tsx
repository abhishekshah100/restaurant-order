'use client';

import type { CashSessionSummary } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { differenceKind } from '@/lib/cashRegister';
import { cx } from '@/lib/cx';
import type { Price } from '@/types/menu';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useDrawerName } from './useDrawerName';
import styles from './CashRegister.module.css';

/** How a count came out, as a chip: Matches, ₹50 short, ₹20 extra. */
export function ResultChip({ difference }: { difference: Price }) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const kind = differenceKind(difference);
  return (
    <span className={cx(styles.chip, styles[kind])}>
      {kind === 'match'
        ? t('adminCash.close.match')
        : kind === 'short'
          ? t('adminCash.close.short', { amount: money.format(-difference) })
          : t('adminCash.close.over', { amount: money.format(difference) })}
    </span>
  );
}

/** A closed drawer's check, as a chip: Needs a check or Checked (none when it wasn't needed). */
export function CheckChip({ session }: { session: CashSessionSummary }) {
  const t = useContent('common');
  if (!session.overLimit) return null;
  return session.checked ? (
    <span className={cx(styles.chip, styles.match)}>{t('adminCash.checked')}</span>
  ) : (
    <span className={cx(styles.chip, styles.short)}>{t('adminCash.needsReview')}</span>
  );
}

/** One register session in a list: when, who closed it, what was counted and how it came out. */
export function SessionRow({
  session: s,
  onOpen,
}: {
  session: CashSessionSummary;
  onOpen: () => void;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const name = useDrawerName();
  const closed = s.closedAt !== undefined;
  return (
    <button
      type="button"
      className={styles.historyRow}
      aria-label={t('adminCash.history.view', { when: name.when(s) })}
      onClick={onOpen}
    >
      <span className={styles.historyMain}>
        <strong>{name.date(s)}</strong>
        <span className={styles.muted}>
          {name.hours(s)}
          {s.closedBy ? ` · ${s.closedBy}` : ''}
        </span>
      </span>
      <span className={styles.historyNumbers}>
        {closed ? (
          <>
            <span>{money.format(s.counted ?? 0)}</span>
            <ResultChip difference={s.difference ?? 0} />
            <CheckChip session={s} />
          </>
        ) : (
          <span className={cx(styles.chip, styles.isOpen)}>{t('adminCash.status.open')}</span>
        )}
      </span>
    </button>
  );
}
