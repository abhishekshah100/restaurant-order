import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import {
  laneTickets,
  NARROW_LANES,
  type KitchenLane,
  type KitchenTicket,
  type NarrowLane,
} from '@/lib/kitchenBoard';
import { TicketCard, type TicketCardProps } from './TicketCard';
import styles from './KitchenBoard.module.css';

const LANE_ICONS = { new: 'bell', cooking: 'flame', ready: 'cloche', toCook: 'flame' } as const;

/** The tickets in their lanes: three equal columns side by side, or on a narrow screen two tabs. */
export function BoardLanes({
  wide,
  lanes,
  byLane,
  tab,
  onTab,
  filtered,
  cardProps,
  picked,
  onOpen,
}: {
  wide: boolean;
  /** The lanes on the screen: all three, or the open tab. */
  lanes: readonly (KitchenLane | NarrowLane)[];
  byLane: ReturnType<typeof laneTickets>;
  tab: NarrowLane;
  onTab: (tab: NarrowLane) => void;
  /** Something is filtered or searched for: an empty lane says nothing matches. */
  filtered: boolean;
  cardProps: (ticket: KitchenTicket) => TicketCardProps;
  /** The ticket picked from the keyboard. */
  picked: string | null;
  onOpen: (key: string) => void;
}) {
  const t = useContent('kitchen');
  const newCount = byLane.new.filter((ticket) => ticket.stage === 'new').length;
  return (
    <div className={styles.board}>
      {!wide && (
        <div className={styles.laneSwitch} role="group" aria-label={t('board.lanes.label')}>
          {NARROW_LANES.map((l) => (
            <button
              key={l}
              type="button"
              className={styles.laneTab}
              data-lane={l}
              aria-pressed={tab === l}
              onClick={() => onTab(l)}
            >
              <Icon name={LANE_ICONS[l]} size="xs" />
              {t(`board.lanes.${l}`)}
              <span className={styles.laneTabCount}>{byLane[l].length}</span>
              {/* Oldest first, so a new ticket can be below the fold: the tab says so. */}
              {l === 'toCook' && newCount > 0 && (
                <span className={styles.laneTabNew}>
                  {t('board.lanes.newCount', { count: newCount })}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Three equal columns (from 1024px), however many tickets each holds. */}
      <div className={styles.lanes}>
        {lanes.map((l) => {
          const list = byLane[l];
          return (
            <section
              key={l}
              className={styles.lane}
              data-lane={l}
              data-empty={list.length === 0 || undefined}
              aria-labelledby={`kitchen-lane-${l}`}
            >
              <header className={styles.laneHead}>
                <span className={styles.laneIcon} aria-hidden="true">
                  <Icon name={LANE_ICONS[l]} size="sm" />
                </span>
                <span className={styles.laneTitle}>
                  <h2 id={`kitchen-lane-${l}`}>{t(`board.lanes.${l}`)}</h2>
                  <span className={styles.laneHint}>{t(`board.lanes.hint.${l}`)}</span>
                </span>
                <span className={styles.laneCount}>{list.length}</span>
              </header>
              {list.length > 0 ? (
                <ul className={styles.tickets}>
                  {list.map((ticket) => (
                    <li key={ticket.key}>
                      <TicketCard
                        {...cardProps(ticket)}
                        picked={picked === ticket.key}
                        onOpen={onOpen}
                        showStage={l === 'toCook'}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={styles.laneEmpty}>
                  <span className={styles.laneEmptyIcon} aria-hidden="true">
                    <Icon name={filtered ? 'search' : LANE_ICONS[l]} size="md" />
                  </span>
                  <p>{filtered ? t('board.lanes.noMatch') : t(`board.lanes.empty.${l}`)}</p>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
