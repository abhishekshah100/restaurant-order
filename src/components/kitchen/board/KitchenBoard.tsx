'use client';

import dynamic from 'next/dynamic';
import { useCallback, useMemo, useState, type CSSProperties } from 'react';
import { useContent } from '@/api/hooks';
import { useDismissTicket } from '@/api/mutations';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Dialog, EmptyState } from '@/components/ui';
import { DESKTOP_QUERY, useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { MODE_FILTERS, type ModeFilter } from '@/lib/adminOrders';
import { cx } from '@/lib/cx';
import {
  allDay,
  boardStats,
  boardTickets,
  KITCHEN_LANES,
  laneTickets,
  modeCounts,
  newTicketsOutsideStation,
  nextKitchenStep,
  PASS_STATION,
  roundKey,
  ticketAtStation,
  ticketLabels,
  ticketsByStation,
  type KitchenTicket,
  type NarrowLane,
} from '@/lib/kitchenBoard';
import { TEXT_SCALE, useKitchenPrefs } from '../shell/useKitchenPrefs';
import { useKitchenThemeClass } from '../shell/useKitchenTheme';
import { useSoundUnlock } from '../shell/useSoundUnlock';
import { useKitchenOutbox } from '../useKitchenOutbox';
import { useKitchenTickets } from '../useKitchenTickets';
import { useTicketWhere } from '../useTicketWhere';
import { AllDayList } from './AllDayList';
import { BoardBanners } from './BoardBanners';
import { BoardLanes } from './BoardLanes';
import { BoardToolbar } from './BoardToolbar';
import { useSlipHeading } from './KotPrint';
import { TicketCard } from './TicketCard';
import { useBoardArrivals } from './useBoardArrivals';
import { useBoardKeyboard } from './useBoardKeyboard';
import { useBoardStation } from './useBoardStation';
import { useConnection } from './useConnection';
import { useSlipPrinter } from './useSlipPrinter';
import { useTicketActions } from './useTicketActions';
import { useWaitingReminder } from './useWaitingReminder';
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
  const { branch } = useAdminWorkspace();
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
  const { station, setStation } = useBoardStation(prefs, updatePrefs, kitchen);
  // A preparation station's own screen: each ticket in the lane of that station's part, its
  // steps for that station only.
  const atStation = stationsOn && station !== 'all' && station !== PASS_STATION;
  const tickets = useMemo(
    () => (atStation ? allTickets?.map((t) => ticketAtStation(t, station)) : allTickets),
    [allTickets, atStation, station],
  );
  const wide = useMediaQuery(DESKTOP_QUERY);
  const [tab, setTab] = useState<NarrowLane>('toCook');
  const [allDayOpen, setAllDayOpen] = useState(false);
  // The dish a cook is taking off the menu from a ticket (the Menu page's own dialog).
  // The item the kitchen can't make: its ticket and place on it.
  const [cantMake, setCantMake] = useState<{ key: string; index: number } | null>(null);
  const slipsOf = useBoardArrivals({
    tickets,
    station,
    prefs,
    printClaimed,
    setAnnouncement: actions.setAnnouncement,
    kitchen,
  });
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
    content = (
      <>
        <BoardToolbar
          mode={mode}
          onMode={setMode}
          byMode={view.byMode}
          station={station}
          onStation={setStation}
          stations={stations}
          restricted={restricted}
          query={query}
          onQuery={setQuery}
          stats={stats}
          allDayCount={allDayCount}
          onAllDay={() => setAllDayOpen(true)}
        />

        <BoardBanners
          hiddenNewTickets={hiddenNewTickets}
          station={station}
          onShowAll={() => setStation('all')}
          kitchen={kitchen}
          connection={connection}
          unsent={unsent}
          soundBlocked={soundBlocked}
        />

        <BoardLanes
          wide={wide}
          lanes={lanes}
          byLane={view.lanes}
          tab={tab}
          onTab={setTab}
          filtered={filtered}
          cardProps={cardProps}
          picked={picked}
          onOpen={setOpenKey}
        />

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
