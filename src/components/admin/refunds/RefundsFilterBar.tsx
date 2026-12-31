import { useContent } from '@/api/hooks';
import { Button, Chip, SearchField, Select } from '@/components/ui';
import {
  reasonTotals,
  refundsSummary,
  refundStaff,
  type RefundsEntry,
  type RefundsFilters,
} from '@/lib/refundsReport';
import { useReasonLabel } from './useReasonLabel';
import styles from './RefundsPage.module.css';

/** The list with nothing left out. */
export const ALL_REFUNDS: RefundsFilters = {
  kind: 'all',
  part: 'all',
  reason: 'all',
  staff: 'all',
  query: '',
};

/** All / Refunds / Cancellations, a search, and More filters (reason, who gave it back). */
export function RefundsFilterBar({
  filters,
  onFilters,
  moreFilters,
  onMoreFilters,
  entries,
  summary,
  reasons,
}: {
  filters: RefundsFilters;
  onFilters: (filters: RefundsFilters) => void;
  moreFilters: boolean;
  onMoreFilters: (open: boolean) => void;
  entries: RefundsEntry[];
  summary: ReturnType<typeof refundsSummary>;
  reasons: ReturnType<typeof reasonTotals>;
}) {
  const t = useContent('common');
  const reasonLabel = useReasonLabel();
  const staff = refundStaff(entries);
  const filtered =
    filters.kind !== 'all' ||
    (filters.part ?? 'all') !== 'all' ||
    filters.reason !== 'all' ||
    filters.staff !== 'all' ||
    filters.query.trim() !== '';
  const counts = {
    all: entries.length,
    refund: entries.filter((e) => e.kind === 'refund').length,
    cancel: entries.filter((e) => e.kind === 'cancel').length,
  };
  const partCounts = {
    all: counts.cancel,
    order: summary.cancelled,
    round: summary.cancelledRounds,
    ranOut: summary.ranOut,
  };
  return (
    <>
      <div className={styles.tabs} role="group" aria-label={t('adminRefunds.filters.label')}>
        {(['all', 'refund', 'cancel'] as const).map((k) => (
          <Chip
            key={k}
            pressed={filters.kind === k}
            count={counts[k]}
            onClick={() => onFilters({ ...filters, kind: k, part: 'all' })}
          >
            {t(`adminRefunds.filters.${k}`)}
          </Chip>
        ))}
      </div>
      {filters.kind === 'cancel' && counts.cancel > 0 && (
        <div
          className={styles.parts}
          role="group"
          aria-label={t('adminRefunds.filters.parts.label')}
        >
          {(['all', 'order', 'round', 'ranOut'] as const).map((p) => (
            <Chip
              key={p}
              pressed={(filters.part ?? 'all') === p}
              count={partCounts[p]}
              onClick={() => onFilters({ ...filters, part: p })}
            >
              {t(`adminRefunds.filters.parts.${p}`)}
            </Chip>
          ))}
        </div>
      )}
      <div className={styles.searchRow}>
        <SearchField
          value={filters.query}
          onChange={(query) => onFilters({ ...filters, query })}
          label={t('adminRefunds.filters.search')}
          placeholder={t('adminRefunds.filters.search')}
        />
        <Button
          size="sm"
          variant="secondary"
          iconStart="sliders"
          className={styles.moreButton}
          aria-expanded={moreFilters}
          onClick={() => onMoreFilters(!moreFilters)}
        >
          {t('adminRefunds.filters.more')}
        </Button>
        {filtered && (
          <Button
            size="sm"
            variant="ghost"
            iconStart="x"
            className={styles.clear}
            onClick={() => onFilters(ALL_REFUNDS)}
          >
            {t('adminRefunds.filters.clear')}
          </Button>
        )}
      </div>
      {moreFilters && (
        <div className={styles.filters}>
          <Select
            id="refunds-reason"
            label={t('adminRefunds.filters.reason')}
            value={filters.reason}
            onChange={(event) => onFilters({ ...filters, reason: event.target.value })}
          >
            <option value="all">{t('adminRefunds.filters.allReasons')}</option>
            {reasons.map((r) => (
              <option key={`${r.kind}:${r.reason}`} value={`${r.kind}:${r.reason}`}>
                {t('adminRefunds.reasons.option', {
                  kind: t(`adminRefunds.list.${r.kind}`),
                  reason: reasonLabel(r.kind, r.reason),
                })}
              </option>
            ))}
          </Select>
          <Select
            id="refunds-staff"
            label={t('adminRefunds.filters.staff')}
            value={filters.staff}
            onChange={(event) => onFilters({ ...filters, staff: event.target.value })}
          >
            <option value="all">{t('adminRefunds.filters.allStaff')}</option>
            {staff.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </div>
      )}
    </>
  );
}
