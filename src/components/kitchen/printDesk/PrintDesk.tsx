'use client';

import { useEffect, useRef, useState } from 'react';
import { useContent } from '@/api/hooks';
import { ToggleRow } from '@/components/admin/settings/shared/SettingsEditor';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { Button, Chip, Icon } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import type { KotSlip } from '@/lib/kitchenBoard';
import { slipKey, testSlip, versionKey, waitingSlips } from '@/lib/ticketPrinting';
import type { OrderItem } from '@/types/order';
import { useSlipHeading } from '../board/KotPrint';
import { useConnection } from '../board/useConnection';
import { useSlipPrinter } from '../board/useSlipPrinter';
import { useKitchenPrefs } from '../shell/useKitchenPrefs';
import { useKitchenTickets } from '../useKitchenTickets';
import { useTicketWhere } from '../useTicketWhere';
import styles from './PrintDesk.module.css';

/** How often the desk looks at the time (the connection's age). */
const REFRESH_MS = 15_000;

/** The slips printed here this visit, newest first, as many as the list keeps. */
const LOG_SIZE = 50;

interface Printed {
  id: string;
  at: Date;
  slip: KotSlip;
}

/**
 * /admin/kitchen-dashboard/print-desk/: a device next to a printer (a bar with no screen, a
 * counter) prints the station tickets (KOT, BOT…) of the stations it's set to, as orders come
 * in, are changed or cancelled. Each slip is claimed first (useSlipPrinter): one device prints
 * it, whichever is first, so a station screen with auto-print and the desk never both print one.
 * Back after a reload or a lost connection, it prints what it missed today, oldest first (the
 * server knows what was printed). A list of what it printed, each to print again (COPY).
 */
export function PrintDesk() {
  const t = useContent('kitchen');
  const { clock } = useAdminWorkspace();
  const kitchen = useKitchenTickets();
  const { tickets, stations, stationsOn, restricted, categoryOf, dishOf, stationOrder } = kitchen;
  const [prefs, updatePrefs] = useKitchenPrefs();
  const heading = useSlipHeading(kitchen);
  const printer = useSlipPrinter(dishOf, heading);
  const { printClaimed, print } = printer;
  const whereOf = useTicketWhere();
  const now = useNow(REFRESH_MS);
  const connection = useConnection(kitchen.updatedAt, kitchen.failing, now);

  // The stations it prints for: those picked that are still there; none picked, every one
  // (someone given stations in Settings › Staff: every one of theirs). One kitchen: all of it.
  const ids = stations.map((s) => s.id);
  const picked = prefs.deskStations.filter((id) => ids.includes(id));
  const chosen: readonly string[] | 'all' = !stationsOn
    ? 'all'
    : picked.length > 0
      ? picked
      : restricted
        ? ids
        : 'all';
  const toggle = (id: string) =>
    updatePrefs({
      deskStations: picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id],
    });

  // Slip versions asked for already on this visit (each is claimed once), the dishes on each
  // slip printed (for what a change brought on and took off), and what printed here.
  const asked = useRef(new Set<string>());
  const [dishes, setDishes] = useState<ReadonlyMap<string, readonly OrderItem[]>>(new Map());
  const [log, setLog] = useState<readonly Printed[]>([]);
  const waiting = tickets
    ? waitingSlips(tickets, chosen, stationsOn, categoryOf, dishes, stationOrder)
    : [];

  // Printing on: each slip waiting is claimed (once) and printed if it's this device's.
  useEffect(() => {
    if (!prefs.deskPrint) return;
    const batch = waiting.filter((slip) => !asked.current.has(versionKey(slip)));
    if (batch.length === 0) return;
    batch.forEach((slip) => asked.current.add(versionKey(slip)));
    void printClaimed(batch).then((mine) => {
      setDishes((was) => {
        const next = new Map(was);
        batch.forEach((slip) => {
          if (slip.kind !== 'cancelled') {
            next.set(slipKey(slip.ticket, slip.station), slip.ticket.items);
          }
        });
        return next;
      });
      if (mine.length === 0) return;
      const at = new Date();
      setLog((was) =>
        [
          ...mine.map((slip) => ({ id: `${versionKey(slip)}:${slip.kind}`, at, slip })).reverse(),
          ...was,
        ].slice(0, LOG_SIZE),
      );
    });
  });

  // "BOT 11 · Table 5 · Token 12".
  const label = (slip: KotSlip) =>
    [
      heading(slip).number ?? kitchen.ticketName(slip.station),
      whereOf(slip.ticket),
      slip.ticket.token !== undefined && t('kot.token', { token: slip.ticket.token }),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>{t('printDesk.title')}</h1>
        <p className={styles.intro}>{t('printDesk.intro')}</p>
      </header>

      <section className={styles.panel} aria-labelledby="print-desk-printing">
        <h2 id="print-desk-printing" className="visually-hidden">
          {t('printDesk.title')}
        </h2>
        <ToggleRow
          id="print-desk-on"
          label={t('printDesk.on')}
          hint={t('printDesk.onHint')}
          checked={prefs.deskPrint}
          onChange={(deskPrint) => updatePrefs({ deskPrint })}
        />
        {stationsOn && stations.length > 1 && (
          <fieldset className={styles.stations}>
            <legend className={styles.legend}>{t('printDesk.stations')}</legend>
            <div className={styles.chips}>
              {!restricted && (
                <Chip
                  pressed={picked.length === 0}
                  onClick={() => updatePrefs({ deskStations: [] })}
                >
                  {t('printDesk.allStations')}
                </Chip>
              )}
              {stations.map((s) => (
                <Chip key={s.id} pressed={picked.includes(s.id)} onClick={() => toggle(s.id)}>
                  {s.name}
                </Chip>
              ))}
            </div>
          </fieldset>
        )}
        <p className={styles.status} role="status">
          <Icon name={connection === 'live' ? 'printer' : 'wifioff'} size="sm" />
          {connection !== 'live' && kitchen.updatedAt > 0
            ? t(connection === 'offline' ? 'connection.offlineBanner' : 'connection.staleBanner', {
                time: clock.time(new Date(kitchen.updatedAt)),
              })
            : prefs.deskPrint
              ? t('printDesk.printing')
              : waiting.length > 0
                ? t.plural('printDesk.waiting', waiting.length)
                : t('printDesk.nothingWaiting')}
        </p>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            size="sm"
            iconStart="printer"
            onClick={() => print([testSlip(new Date().toISOString(), t('printDesk.testNote'))])}
          >
            {t('printDesk.test')}
          </Button>
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="print-desk-log">
        <h2 id="print-desk-log" className={styles.heading}>
          {t('printDesk.log')}
        </h2>
        {log.length === 0 ? (
          <p className={styles.empty}>{t('printDesk.logEmpty')}</p>
        ) : (
          <ul className={styles.log}>
            {log.map(({ id, at, slip }) => (
              <li key={id} className={styles.row}>
                <span className={styles.time}>{clock.time(at)}</span>
                <span className={styles.what}>
                  {label(slip)}
                  {slip.kind !== 'new' && (
                    <span className={styles.kind} data-kind={slip.kind}>
                      {t(`kot.${slip.kind}`)}
                    </span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  iconStart="printer"
                  onClick={() => print([{ ...slip, copy: true }])}
                >
                  {t('printDesk.reprint')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.panel} aria-labelledby="print-desk-setup">
        <h2 id="print-desk-setup" className={styles.heading}>
          {t('printDesk.setup')}
        </h2>
        <ol className={styles.steps}>
          <li>{t('printDesk.setupPrinter')}</li>
          <li>{t('printDesk.setupKiosk')}</li>
          <li>{t('printDesk.setupOpen')}</li>
        </ol>
      </section>

      {printer.sheet}
    </div>
  );
}
