'use client';

import dynamic from 'next/dynamic';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Dialog, EmptyState, Icon, SearchField, Select } from '@/components/ui';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { MODE_FILTERS, type ModeFilter } from '@/lib/adminOrders';
import { planModeFilters } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import {
  KITCHEN_LANES,
  NARROW_LANES,
  PASS_STATION,
  allDay,
  boardStats,
  boardTickets,
  laneTickets,
  modeCounts,
  changeSlips,
  newTicketsOutsideStation,
  nextKitchenStep,
  slipsFor,
  roundKey,
  ticketAtStation,
  ticketsByStation,
  ticketLabels,
  type KitchenTicket,
  type NarrowLane,
  type StationFilter,
} from '@/lib/kitchenBoard';
import { playChime } from '../shell/kitchenSound';
import { TEXT_SCALE, useKitchenPrefs } from '../shell/useKitchenPrefs';
import { useKitchenThemeClass } from '../shell/useKitchenTheme';
import { useSoundUnlock } from '../shell/useSoundUnlock';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { useKitchenOutbox } from '../useKitchenOutbox';
import { useKitchenTickets } from '../useKitchenTickets';
import { useTicketWhere } from '../useTicketWhere';
import { AllDayList } from './AllDayList';
import { BoardStats } from './BoardStats';
import { TicketCard } from './TicketCard';
import { useSlipHeading } from './KotPrint';
import { useSlipPrinter } from './useSlipPrinter';
import { useArrivals, useTicketActions, type TicketChange } from './useTicketActions';
import { useBoardKeyboard } from './useBoardKeyboard';
import { useConnection } from './useConnection';
import { useWaitingReminder } from './useWaitingReminder';
import { useDismissTicket } from '@/api/mutations';
import styles from './KitchenBoard.module.css';

// Popups: each downloaded the first time it opens.
const KitchenMessageDialog = dynamic(
  () => import('./KitchenMessageDialog').then((m) => m.KitchenMessageDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);
const CantMakeDialog = dynamic(() => import('./CantMakeDialog').then((m) => m.CantMakeDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/** Urgency and "due in" move on this often (each ticket's clock ticks on its own). */
const BOARD_REFRESH_MS = 15_000;

const LANE_ICONS = { new: 'bell', cooking: 'flame', ready: 'cloche', toCook: 'flame' } as const;

/**
 * /admin/kitchen-dashboard/: the kitchen display, dark like a kitchen screen. Every round guests
 * and waiters send is a ticket, oldest first, in three lanes — New, Cooking, Ready — under one
 * row of tools: order type, station (a menu category, or with Preparation stations one of the
 * branch's own: each then sees, steps, prints and hears only its part), search, the late and
 * to-cook counts, and All day (a side panel). From 1024px the lanes sit side by side in three
 * equal columns, each scrolling on its own. Below 1024px there are two tabs: New and Cooking as
 * one list, so a ticket keeps its place when it's started, and Ready. Start cooking and Mark
 * ready move a ticket on at once; guests' tracking and the waiters' Ready to serve follow. New
 * tickets chime (and print, if this screen prints them), and a ticket left in New reminds; a
 * ticket opens large from its place; a keyboard or bump bar picks and moves tickets; the screen's
 * text size, station and the rest are its own (Screen settings). Connection warnings appear above
 * the board. Read from GET /admin/branches/:branchId/orders, polled every 15 s.
 */
export function KitchenBoard() {
  const t = useContent('kitchen');
  const common = useContent('common');
  const kitchen = useKitchenTickets();
  const {
    tickets: allTickets,
    stations,
    stationsOn,
    restricted,
    categoryOf,
    dishOf,
    ticketName,
    prepNameOf,
    stationOrder,
  } = kitchen;
  const now = useNow(BOARD_REFRESH_MS);
  const actions = useTicketActions();
  const { branch, clock } = useAdminWorkspace();
  const [prefs, updatePrefs] = useKitchenPrefs();
  const themeClass = useKitchenThemeClass();
  const whereOf = useTicketWhere();
  // A printed slip: "Bar order" and "BOT 11" (one kitchen: "Kitchen order", "KOT 23").
  const slipHeading = useSlipHeading({ ticketName, prepNameOf, stationsOn });
  const kot = useSlipPrinter(dishOf, slipHeading);
  const { print: printKot, printClaimed } = kot;
  const soundBlocked = useSoundUnlock(prefs.sound);
  const connection = useConnection(kitchen.updatedAt, kitchen.failing, now);
  const [mode, setMode] = useState<ModeFilter>('all');
  const [query, setQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  // The ticket whose order the kitchen is messaging the waiters about.
  const [messageKey, setMessageKey] = useState<string | null>(null);
  // This screen's station is kept on the device (a station's own tablet), and can come in the
  // address: /admin/kitchen-dashboard/?station=tandoor.
  // Taken once: picking another station afterwards keeps it.
  const stationParam = useQueryParam('station');
  const stationTaken = useRef(false);
  useEffect(() => {
    if (!stationParam || stationTaken.current) return;
    stationTaken.current = true;
    updatePrefs({ station: stationParam });
  }, [stationParam, updatePrefs]);
  // A station gone since (from the menu, or removed) shows everything; someone given stations
  // (Settings › Staff) sees one of theirs instead, never everything or the pass.
  const station: StationFilter =
    prefs.station === PASS_STATION && !restricted
      ? PASS_STATION
      : (stations.find((c) => c.id === prefs.station)?.id ??
        (restricted ? (stations[0]?.id ?? 'all') : 'all'));
  const setStation = (next: StationFilter) => updatePrefs({ station: next });
  // A preparation station's own screen: each ticket in the lane of that station's part, its
  // steps for that station only.
  const atStation = stationsOn && station !== 'all' && station !== PASS_STATION;
  const tickets = useMemo(
    () => (atStation ? allTickets?.map((t) => ticketAtStation(t, station)) : allTickets),
    [allTickets, atStation, station],
  );
  // What this screen prints of tickets: a station's own dishes on its screen; on All stations
  // or the Pass, one slip per station (KOT, BOT…); with one kitchen, the whole ticket.
  const slipsOf = useCallback(
    (list: readonly KitchenTicket[]) =>
      // A station's card on All stations prints its own slip, under the round's own key.
      list.flatMap((t) =>
        slipsFor(
          { ...t, key: roundKey(t) },
          t.station ?? station,
          stationsOn,
          categoryOf,
          stationOrder,
        ),
      ),
    [categoryOf, station, stationOrder, stationsOn],
  );
  const wide = useMediaQuery(DESKTOP_QUERY);
  const [tab, setTab] = useState<NarrowLane>('toCook');
  const [allDayOpen, setAllDayOpen] = useState(false);
  // The dish a cook is taking off the menu from a ticket (the Menu page's own dialog).
  // The item the kitchen can't make: its ticket and place on it.
  const [cantMake, setCantMake] = useState<{ key: string; index: number } | null>(null);
  // New tickets: a chime, and a printed ticket where this screen prints them.
  // A preparation station hears and prints only tickets with its dishes, and only those.
  const onArrive = useCallback(
    (arrived: KitchenTicket[]) => {
      const mine = slipsOf(arrived);
      if (mine.length === 0) return;
      if (prefs.sound) playChime('arrival');
      if (prefs.autoPrint) void printClaimed(mine);
    },
    [slipsOf, prefs.sound, prefs.autoPrint, printClaimed],
  );
  // A ticket changed or cancelled: the arrival chime, as it may be on the stove already, and a
  // CHANGED / CANCELLED slip where this screen prints. A station hears only of its own dishes.
  const onChange = useCallback(
    (changes: TicketChange[]) => {
      const touched = changes.map((change) => ({
        change,
        slips: changeSlips(change, station, stationsOn, categoryOf, stationOrder),
      }));
      const slips = touched.flatMap((c) => c.slips);
      if (slips.length > 0) {
        if (prefs.sound) playChime('arrival');
        if (prefs.autoPrint) void printClaimed(slips);
      }
      return touched.filter((c) => c.slips.length > 0).map((c) => c.change.ticket);
    },
    [categoryOf, prefs.autoPrint, prefs.sound, printClaimed, station, stationOrder, stationsOn],
  );
  useArrivals(tickets, actions.setAnnouncement, onArrive, onChange);
  // A cancelled ticket the kitchen has seen and put away: off every kitchen screen (the server
  // keeps it), or it goes by itself after a while.
  const { mutate: dismissTicket } = useDismissTicket();
  const dismiss = useCallback(
    (key: string) => {
      const ticket = tickets?.find((t) => t.key === key);
      if (ticket) {
        dismissTicket({ branchId: branch.id, orderId: ticket.orderId, round: ticket.round });
      }
    },
    [branch.id, dismissTicket, tickets],
  );
  const onCantMake = useCallback(
    (ticket: KitchenTicket, index: number) => setCantMake({ key: ticket.key, index }),
    [],
  );
  useWaitingReminder(tickets, prefs.sound && prefs.reminders);
  // This screen's taps not sent yet (no connection), at this branch.
  const unsent = useKitchenOutbox().filter((e) => e.branchId === branch.id && e.tries > 0).length;

  const view = useMemo(() => {
    if (!tickets) return null;
    const filters = { mode, station, query };
    // All stations: a round made at several stations shows a card per station, in its lane.
    const cards = stationsOn && station === 'all' ? ticketsByStation(tickets) : tickets;
    const shown = boardTickets(cards, filters, categoryOf, now ?? undefined);
    return {
      shown,
      lanes: laneTickets(shown),
      byMode: modeCounts(tickets, { station, query }, categoryOf, MODE_FILTERS),
      // The counts follow the type and station chosen, not the search.
      allDay: allDay(
        boardTickets(tickets, { mode, station, query: '' }, categoryOf),
        categoryOf,
        stations.map((c) => c.id),
      ),
    };
  }, [stations, categoryOf, mode, now, query, station, stationsOn, tickets]);
  const stats = useMemo(() => (tickets && now ? boardStats(tickets, now) : null), [now, tickets]);
  const hiddenNewTickets = useMemo(
    () => newTicketsOutsideStation(tickets ?? [], station, categoryOf),
    [categoryOf, station, tickets],
  );
  const selectedStation = stations.find((s) => s.id === station);
  const selectedStationName = selectedStation?.shortName ?? selectedStation?.name ?? '';

  // The lanes on the screen: all three, or the open tab.
  const lanes = useMemo(() => (wide ? KITCHEN_LANES : [tab]), [tab, wide]);
  // The keyboard picks tickets in the order they're shown: New, then Cooking, then Ready.
  const shownInOrder = useMemo(
    () => (view ? lanes.flatMap((l) => view.lanes[l]) : []),
    [lanes, view],
  );
  const { step } = actions;
  const picked = useBoardKeyboard(shownInOrder, {
    onNext: (ticket) => {
      const next = nextKitchenStep(ticket.stage);
      if (next) step(ticket, next);
    },
    onOpen: (ticket) => setOpenKey(ticket.key),
    onPrint: (ticket) => printKot(slipsOf([ticket])),
    onUndo: actions.undoLast,
  });
  // A card's ticket: a station's own card on All stations, else the round's.
  const ticketOf = (key: string | null | undefined) =>
    key
      ? (view?.shown.find((ticket) => ticket.key === key) ??
        tickets?.find((ticket) => ticket.key === key))
      : undefined;
  const openTicket = ticketOf(openKey);
  const messageTicket = ticketOf(messageKey);
  const cantMakeTicket = ticketOf(cantMake?.key);
  const stationNameOf = useCallback(
    (id: string | undefined) => {
      const found = stations.find((c) => c.id === id);
      return found ? (found.shortName ?? found.name) : t('pass.other');
    },
    [stations, t],
  );
  const { setPlated } = actions;
  const onStationDone = useCallback(
    (ticket: KitchenTicket, indexes: number[]) => setPlated(ticket, indexes, true),
    [setPlated],
  );
  const cardProps = (ticket: KitchenTicket) => ({
    ticket,
    now,
    station,
    categoryOf,
    dishOf,
    onCantMake,
    onTogglePlated: actions.togglePlated,
    onDismiss: dismiss,
    onMessage: setMessageKey,
    onStep: actions.step,
    waiting: actions.waiting.has(roundKey(ticket)),
    stationNameOf,
    onStationDone,
    numbers: ticketLabels(
      ticket,
      ticket.station ?? station,
      stationsOn,
      ticketName,
      stationOrder,
    ).join(' · '),
  });

  let content;
  if (tickets && view) {
    const filtered =
      mode !== 'all' || (station !== 'all' && station !== PASS_STATION) || query.trim() !== '';
    const allDayCount = view.allDay.reduce((n, g) => n + g.quantity, 0);
    const newCount = view.lanes.new.filter((ticket) => ticket.stage === 'new').length;
    content = (
      <>
        <div className={styles.toolbar}>
          <div className={styles.modes} role="group" aria-label={t('board.filters.modes')}>
            {planModeFilters(branch).map((m) => (
              <button
                key={m}
                type="button"
                className={styles.mode}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === 'all' ? t('board.filters.allModes') : common(`modes.${m}`)}
                <span className={styles.modeCount}>{view.byMode[m]}</span>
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
            onChange={(event) => setStation(event.target.value as StationFilter)}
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
            onChange={setQuery}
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
            onClick={() => setAllDayOpen(true)}
            meta={allDayCount}
            aria-haspopup="dialog"
          >
            {t('board.allDay.open')}
          </Button>
        </div>

        {!restricted && station !== 'all' && station !== PASS_STATION && hiddenNewTickets > 0 && (
          <div className={cx(styles.banner, styles.stationWarning)} data-tone="warn" role="status">
            <Icon name="alert" size="sm" />
            <span className={styles.stationWarningMessage}>
              {t.plural('board.stationAlert.message', hiddenNewTickets, {
                station: selectedStationName,
              })}
            </span>
            <Button
              variant="secondary"
              size="sm"
              iconStart="list"
              onClick={() => setStation('all')}
            >
              {t('board.stationAlert.showAll')}
            </Button>
          </div>
        )}

        {connection !== 'live' && kitchen.updatedAt > 0 && (
          <p className={styles.banner} data-tone="warn" role="status">
            <Icon name="wifioff" size="sm" />
            {t(connection === 'offline' ? 'connection.offlineBanner' : 'connection.staleBanner', {
              time: clock.time(new Date(kitchen.updatedAt)),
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
                  onClick={() => setTab(l)}
                >
                  <Icon name={LANE_ICONS[l]} size="xs" />
                  {t(`board.lanes.${l}`)}
                  <span className={styles.laneTabCount}>{view.lanes[l].length}</span>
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
              const list = view.lanes[l];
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
                            onOpen={setOpenKey}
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

        {/* Only rendered while open: the list is worked out with the board anyway. */}
        {allDayOpen && (
          <Dialog
            open
            className={themeClass}
            onClose={() => setAllDayOpen(false)}
            title={t('board.allDay.title')}
            description={t('board.allDay.subtitle')}
            presentation="panel"
          >
            <AllDayList groups={view.allDay} categories={stations} />
          </Dialog>
        )}

        {/* A ticket opened large: everything on it, its buttons, and Print. */}
        {openTicket && (
          <Dialog
            open
            onClose={() => setOpenKey(null)}
            title={t('expanded.title', { where: whereOf(openTicket), order: openTicket.orderId })}
            presentation="modal"
            className={cx(themeClass, styles.openDialog)}
            footer={
              <Button
                variant="secondary"
                iconStart="printer"
                onClick={() => printKot(slipsOf([openTicket]))}
              >
                {t('ticket.print')}
              </Button>
            }
          >
            <TicketCard {...cardProps(openTicket)} large />
          </Dialog>
        )}
        {kot.sheet}
        {messageTicket && (
          <KitchenMessageDialog ticket={messageTicket} onClose={() => setMessageKey(null)} />
        )}

        {cantMakeTicket && cantMake && (
          <CantMakeDialog
            ticket={cantMakeTicket}
            index={cantMake.index}
            dish={dishOf(cantMakeTicket.items[cantMake.index]?.dishSlug ?? '')}
            onClose={() => setCantMake(null)}
          />
        )}
      </>
    );
  } else if (kitchen.isError) {
    content = (
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('error.title')}
        className={styles.state}
        actions={
          <Button
            iconStart="refresh"
            loading={kitchen.isFetching}
            onClick={() => kitchen.refetch()}
          >
            {t('error.retry')}
          </Button>
        }
      >
        {t('error.body')}
      </EmptyState>
    );
  } else {
    content = <div className={styles.skeleton} role="status" aria-label={t('loading')} />;
  }

  return (
    <div
      className={styles.page}
      style={{ '--ticket-zoom': TEXT_SCALE[prefs.textSize] } as CSSProperties}
    >
      {/* The bar above names the page; the heading is for screen readers. */}
      <h1 className="visually-hidden">{t('board.title')}</h1>
      <p className="visually-hidden" role="status" aria-live="polite">
        {actions.announcement}
      </p>
      {content}
    </div>
  );
}
