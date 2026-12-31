import { useContent } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { Button, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { PASS_STATION, type StationFilter } from '@/lib/kitchenBoard';
import { useKitchenTickets } from '../useKitchenTickets';
import { useConnection } from './useConnection';
import styles from './KitchenBoard.module.css';

/**
 * Above the board: new tickets at another station, no connection (or an old copy), taps not sent
 * yet, and sound the browser is holding back.
 */
export function BoardBanners({
  hiddenNewTickets,
  station,
  onShowAll,
  kitchen: { restricted, stations, updatedAt },
  connection,
  unsent,
  soundBlocked,
}: {
  /** New tickets this station's screen doesn't show. */
  hiddenNewTickets: number;
  station: StationFilter;
  onShowAll: () => void;
  kitchen: Pick<ReturnType<typeof useKitchenTickets>, 'restricted' | 'stations' | 'updatedAt'>;
  connection: ReturnType<typeof useConnection>;
  /** This screen's taps still waiting for the connection. */
  unsent: number;
  soundBlocked: boolean;
}) {
  const t = useContent('kitchen');
  const { clock } = useAdminWorkspace();
  const selectedStation = stations.find((s) => s.id === station);
  const selectedStationName = selectedStation?.shortName ?? selectedStation?.name ?? '';
  return (
    <>
      {!restricted && station !== 'all' && station !== PASS_STATION && hiddenNewTickets > 0 && (
        <div className={cx(styles.banner, styles.stationWarning)} data-tone="warn" role="status">
          <Icon name="alert" size="sm" />
          <span className={styles.stationWarningMessage}>
            {t.plural('board.stationAlert.message', hiddenNewTickets, {
              station: selectedStationName,
            })}
          </span>
          <Button variant="secondary" size="sm" iconStart="list" onClick={onShowAll}>
            {t('board.stationAlert.showAll')}
          </Button>
        </div>
      )}

      {connection !== 'live' && updatedAt > 0 && (
        <p className={styles.banner} data-tone="warn" role="status">
          <Icon name="wifioff" size="sm" />
          {t(connection === 'offline' ? 'connection.offlineBanner' : 'connection.staleBanner', {
            time: clock.time(new Date(updatedAt)),
          })}
        </p>
      )}
      {unsent > 0 && (
        <p className={styles.banner} data-tone="warn" role="status">
          <Icon name="wifioff" size="sm" />
          {t.plural('outbox.banner', unsent)}
        </p>
      )}
      {soundBlocked && (
        <p className={styles.banner} data-tone="info">
          <Icon name="bell" size="sm" />
          {t('soundBlocked')}
        </p>
      )}
    </>
  );
}
