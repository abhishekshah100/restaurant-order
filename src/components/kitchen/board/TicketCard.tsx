'use client';

import { memo } from 'react';
import type { KitchenStep } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import {
  allDishesDone,
  justChanged,
  PASS_STATION,
  stationDishesLeft,
  stationItems,
  ticketUrgency,
  type CategoryOf,
  type KitchenTicket,
  type StationFilter,
} from '@/lib/kitchenBoard';
import type { Dish } from '@/types/menu';
import { useTicketWhere } from '../useTicketWhere';
import { TicketFoot } from './TicketFoot';
import { TicketHead } from './TicketHead';
import { TicketItem } from './TicketItem';
import { TicketNotices } from './TicketNotices';
import styles from './TicketCard.module.css';

/** A ticket placed this recently is flagged New. */
const FRESH_MS = 60_000;

export interface TicketCardProps {
  ticket: KitchenTicket;
  /** The board's time (urgency, due in); null until hydrated. */
  now: Date | null;
  station: StationFilter;
  categoryOf: CategoryOf;
  /** The dish on the menu now, for its choices' names and whether it's in stock. */
  dishOf: (slug: string) => Dish | undefined;
  /**
   * Stable callbacks (one for every ticket), so a card re-renders only when its ticket does.
   * An item's tick is the ticket's own (`plated`, shared by every kitchen screen).
   */
  onTogglePlated: (ticket: KitchenTicket, index: number) => void;
  /** A step forward, or (`back`) a recall. */
  onStep: (ticket: KitchenTicket, step: KitchenStep, back?: boolean) => void;
  /** Takes a cancelled ticket off the board before it goes by itself. */
  onDismiss?: (key: string) => void;
  /** Opens a message to the waiters about the order (running late, an item off, a question). */
  onMessage?: (key: string) => void;
  /** The kitchen can't make an item (its place on the ticket): off the bill, waiters told. */
  onCantMake: (ticket: KitchenTicket, index: number) => void;
  /** A tap on it couldn't be sent yet (no connection): it goes when the connection is back. */
  waiting: boolean;
  /** A station's name (the pass lists each station's progress). */
  stationNameOf?: (station: string | undefined) => string;
  /** Ticks the station's dishes still to finish as plated ("My dishes done"). */
  onStationDone?: (ticket: KitchenTicket, indexes: number[]) => void;
  /** Picked from the keyboard (or a bump bar). */
  picked?: boolean;
  /** Opens the ticket large; the place in its head is the button. */
  onOpen?: (key: string) => void;
  /** Drawn large (the ticket opened on its own). */
  large?: boolean;
  /** Its ticket numbers as the kitchen calls them: "BOT 11" (on All stations, each station's). */
  numbers?: string;
  /** Says New or Cooking on it: in a list that holds both (a narrow screen). */
  showStage?: boolean;
}

/**
 * One ticket, read from a step back: where it goes (table, pickup, delivery) and the day's token
 * in large type, the minutes it has waited (green, amber when due soon, red when late, on the
 * card's edge too), then in smaller type the order and round, the guest and whether they
 * ordered on their phone or a waiter took it; when it's due, the kitchen note, the items (TicketItem: each choice by its slot, what to
 * leave out, notes; tap one when it's plated, or say the kitchen can't make it), a warning when a dish
 * went off the menu since, (with a station chosen, the others are counted, not listed), and the
 * next step: Start cooking (or straight to Ready), Mark ready (Hand to rider for delivery). Ready
 * tickets wait for a waiter or the guest, with how long they've waited.
 */
export const TicketCard = memo(function TicketCard({
  ticket,
  now,
  station,
  categoryOf,
  dishOf,
  onTogglePlated,
  onStep,
  onDismiss,
  onMessage,
  onCantMake,
  waiting,
  stationNameOf,
  onStationDone,
  picked = false,
  onOpen,
  large = false,
  numbers,
  showStage = false,
}: TicketCardProps) {
  const t = useContent('kitchen');
  const whereOf = useTicketWhere();
  const urgency = now ? ticketUrgency(ticket, now) : 'onTime';
  const fresh =
    now && ticket.stage === 'new' && now.getTime() - Date.parse(ticket.placedAt) < FRESH_MS;
  // A station's own card (its screen, or its part on All stations): its dishes only.
  const shown = stationItems(ticket, ticket.station ?? station, categoryOf);
  const elsewhere = ticket.items.length - shown.length;
  const where = whereOf(ticket);
  const toCook = ticket.stage === 'new' || ticket.stage === 'cooking';
  const cancelled = ticket.stage === 'cancelled';
  // Stations: every dish done (ready for the pass); the pass sees each station's progress; a
  // station's own screen ticks off all of its dishes at once.
  const allDone = toCook && allDishesDone(ticket);
  const atPass = station === PASS_STATION;
  // A menu category's screen ticks its dishes off ("My dishes done"); a preparation station's
  // own Start and Ready move its part (`ticket.station`).
  const ownStation = station !== 'all' && !atPass && ticket.station === undefined;
  const mineLeft = ownStation && toCook ? stationDishesLeft(ticket, station, categoryOf) : [];
  // Changed by the guest or a waiter in the last few minutes: read it again.
  const changed = now !== null && justChanged(ticket, now);

  return (
    <article
      className={cx(styles.ticket, large && styles.large)}
      data-ticket={ticket.key}
      data-picked={picked || undefined}
      data-stage={ticket.stage}
      data-changed={changed || undefined}
      data-rush={(ticket.rush && !cancelled) || undefined}
      data-urgency={urgency}
      data-fresh={fresh || undefined}
      data-done={allDone || undefined}
      aria-label={t('ticket.label', { order: ticket.orderId, where })}
    >
      <TicketHead
        ticket={ticket}
        where={where}
        urgency={urgency}
        fresh={Boolean(fresh)}
        changed={changed}
        waiting={waiting}
        onOpen={onOpen}
        numbers={numbers}
        showStage={showStage}
      />
      <TicketNotices
        ticket={ticket}
        now={now}
        station={station}
        categoryOf={categoryOf}
        dishOf={dishOf}
        stationNameOf={stationNameOf}
        allDone={allDone}
      />

      <ul className={styles.items}>
        {ticket.items.map((item, index) =>
          shown.includes(item) ? (
            <TicketItem
              key={`${item.dishSlug}-${index}`}
              item={item}
              dish={dishOf(item.dishSlug)}
              plated={item.plated === true}
              onTogglePlated={cancelled ? undefined : () => onTogglePlated(ticket, index)}
              onCantMake={toCook ? () => onCantMake(ticket, index) : undefined}
            />
          ) : null,
        )}
      </ul>
      {elsewhere > 0 && (
        <p className={styles.elsewhere}>{t.plural('ticket.otherStation', elsewhere)}</p>
      )}
      {ownStation && toCook && onStationDone && mineLeft.length > 0 && (
        <Button
          variant="secondary"
          size="sm"
          iconStart="check"
          className={styles.mineDone}
          onClick={() => onStationDone(ticket, mineLeft)}
          aria-label={t('station.doneLabel', { order: ticket.orderId })}
        >
          {t.plural('station.done', mineLeft.length)}
        </Button>
      )}
      {ownStation && toCook && mineLeft.length === 0 && !allDone && (
        <p className={styles.mineFinished}>
          <Icon name="check" size="xs" />
          {t('station.finished')}
        </p>
      )}

      <TicketFoot ticket={ticket} onStep={onStep} onDismiss={onDismiss} onMessage={onMessage} />
    </article>
  );
});
