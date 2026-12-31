import { useContent } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { Button, SearchField, Select } from '@/components/ui';
import type { ModeFilter } from '@/lib/adminOrders';
import { planModeFilters } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import { boardStats, modeCounts, PASS_STATION, type StationFilter } from '@/lib/kitchenBoard';
import { useKitchenTickets } from '../useKitchenTickets';
import { BoardStats } from './BoardStats';
import styles from './KitchenBoard.module.css';

/** The board's one row of tools: order type, station, search, the late and to-cook counts, All day. */
export function BoardToolbar({
  mode,
  onMode,
  byMode,
  station,
  onStation,
  stations,
  restricted,
  query,
  onQuery,
  stats,
  allDayCount,
  onAllDay,
}: Pick<ReturnType<typeof useKitchenTickets>, 'stations' | 'restricted'> & {
  mode: ModeFilter;
  onMode: (mode: ModeFilter) => void;
  /** How many tickets each order type has. */
  byMode: ReturnType<typeof modeCounts>;
  station: StationFilter;
  onStation: (station: StationFilter) => void;
  query: string;
  onQuery: (query: string) => void;
  stats: ReturnType<typeof boardStats> | null;
  allDayCount: number;
  onAllDay: () => void;
}) {
  const t = useContent('kitchen');
  const common = useContent('common');
  const { branch } = useAdminWorkspace();
  return (
    <div className={styles.toolbar}>
      <div className={styles.modes} role="group" aria-label={t('board.filters.modes')}>
        {planModeFilters(branch).map((m) => (
          <button
            key={m}
            type="button"
            className={styles.mode}
            aria-pressed={mode === m}
            onClick={() => onMode(m)}
          >
            {m === 'all' ? t('board.filters.allModes') : common(`modes.${m}`)}
            <span className={styles.modeCount}>{byMode[m]}</span>
          </button>
        ))}
      </div>
      <Select
        id="kitchen-station"
        label={t('board.filters.stations')}
        hideLabel
        icon="flame"
        className={cx(styles.station, station === 'all' && styles.stationAll)}
        value={station}
        onChange={(event) => onStation(event.target.value as StationFilter)}
      >
        {!restricted && <option value="all">{t('board.filters.allStations')}</option>}
        {!restricted && <option value={PASS_STATION}>{t('board.filters.pass')}</option>}
        {stations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.shortName ?? s.name}
          </option>
        ))}
      </Select>
      <SearchField
        value={query}
        onChange={onQuery}
        label={t('board.filters.search')}
        placeholder={t('board.filters.searchPlaceholder')}
        className={styles.search}
      />
      {stats && (
        <BoardStats stats={stats}>
          {/*
          <div
            className={cx(styles.stat, styles.connection)}
            data-state={connection}
            title={
              kitchen.updatedAt > 0
                ? t('connection.updated', { time: clock.time(new Date(kitchen.updatedAt)) })
                : undefined
            }
          >
            <dt className="visually-hidden">{t('connection.label')}</dt>
            <dd>
              <span className={styles.connectionDot} aria-hidden="true" />
              {connection === 'offline' ? t('connection.offline') : t('connection.live')}
            </dd>
          </div>
          */}
        </BoardStats>
      )}
      <Button
        variant="secondary"
        size="sm"
        iconStart="list"
        className={styles.allDayButton}
        onClick={onAllDay}
        meta={allDayCount}
        aria-haspopup="dialog"
      >
        {t('board.allDay.open')}
      </Button>
    </div>
  );
}
