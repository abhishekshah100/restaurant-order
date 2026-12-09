'use client';

import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { useContent } from '@/api/hooks';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { usePrintWhile } from '@/hooks/usePrintWhile';
import type { KotSlip } from '@/lib/kitchenBoard';
import type { OrderItem } from '@/types/order';
import { allergensIn, kitchenItem } from '@/lib/kitchenItems';
import type { Dish } from '@/types/menu';
import { useTicketWhere } from '../useTicketWhere';
import styles from './KotPrint.module.css';

/** Set on <html> while tickets print: everything else on the page is hidden. */
const PRINTING = 'printing-kot';

/** What a slip is headed: "Bar order", and its number as the station calls it ("BOT 11"). */
export type SlipHeading = (slip: KotSlip) => { title: string; number?: string };

/**
 * Printing station tickets (KOT, BOT…) from the board: `print(slips)` puts them on the page
 * (one after another, a cut between each), opens the browser's print dialog and takes them away
 * after; slips sent while the dialog is open print next, together. 80 mm wide, black on white, large where a cook looks: the ticket number, where it goes,
 * the token, the quantities. A changed ticket says what came on and off; a cancelled one says so
 * first.
 */
export function useKotPrint(dishOf: (slug: string) => Dish | undefined, heading: SlipHeading) {
  const [{ slips }, setQueue] = useState<{
    slips: readonly KotSlip[] | null;
    next: readonly KotSlip[];
  }>({ slips: null, next: [] });

  usePrintWhile(slips !== null, PRINTING, () => {
    setQueue((queue) => ({ slips: null, next: queue.next }));
    // What came meanwhile prints once this sheet is gone (a new print dialog).
    window.setTimeout(() =>
      setQueue((queue) =>
        queue.slips === null && queue.next.length > 0 ? { slips: queue.next, next: [] } : queue,
      ),
    );
  });
  const print = useCallback((more: readonly KotSlip[]) => {
    if (more.length === 0) return;
    setQueue((queue) =>
      queue.slips === null && queue.next.length === 0
        ? { slips: more, next: [] }
        : { slips: queue.slips, next: [...queue.next, ...more] },
    );
  }, []);

  const sheet =
    slips &&
    createPortal(
      <div className={styles.sheet} data-print-sheet="">
        {slips.map((slip) => (
          <Kot
            key={`${slip.ticket.key}:${slip.station}:${slip.kind}`}
            slip={slip}
            heading={heading(slip)}
            dishOf={dishOf}
          />
        ))}
      </div>,
      document.body,
    );

  return { print, sheet };
}

/**
 * How slips are headed (`ticketName`, `prepNameOf`, `stationsOn` from useKitchenTickets): with
 * stations "Bar order" and "BOT 11"; with one kitchen "Kitchen order", "KOT 23".
 */
export function useSlipHeading({
  ticketName,
  prepNameOf,
  stationsOn,
}: {
  ticketName: (id: string) => string;
  prepNameOf: (id: string) => string | undefined;
  stationsOn: boolean;
}): SlipHeading {
  const t = useContent('kitchen');
  return useCallback<SlipHeading>(
    (slip) => {
      const name = ticketName(slip.station);
      const number = slip.ticket.tickets?.[slip.station];
      return {
        title: stationsOn
          ? t('kot.titleStation', { station: prepNameOf(slip.station) ?? name })
          : t('kot.title'),
        ...(number !== undefined ? { number: `${name} ${String(number)}` } : {}),
      };
    },
    [prepNameOf, stationsOn, t, ticketName],
  );
}

function Kot({
  slip,
  heading,
  dishOf,
}: {
  slip: KotSlip;
  heading: { title: string; number?: string };
  dishOf: (slug: string) => Dish | undefined;
}) {
  const { ticket } = slip;
  const t = useContent('kitchen');
  const { clock } = useAdminWorkspace();
  const whereOf = useTicketWhere();
  // As the board flags it: an allergy named in a note, or tagged on the table by the waiter.
  const allergy = allergensIn([
    ticket.kitchenNote,
    ...ticket.items.map((i) => i.note),
    ticket.allergy?.text,
  ]);
  const allergyFlagged = allergy.flagged || ticket.allergy !== undefined;
  const now = new Date();

  return (
    <article className={styles.kot}>
      {(slip.kind !== 'new' || slip.copy) && (
        <p className={styles.banner}>
          {[slip.kind !== 'new' && t(`kot.${slip.kind}`), slip.copy && t('kot.copy')]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <p className={styles.title}>{heading.title}</p>
      {heading.number && <p className={styles.number}>{heading.number}</p>}
      <p className={styles.where}>{whereOf(ticket)}</p>
      {/* Token and order on one line (each kept whole), then when it came in. */}
      <div className={styles.ids}>
        {ticket.token !== undefined && (
          <span className={styles.token}>{t('kot.token', { token: ticket.token })}</span>
        )}
        <span className={styles.order}>{t('kot.order', { order: ticket.orderId })}</span>
      </div>
      <p className={styles.placed}>
        {[
          t('kot.placed', { time: clock.dateTime(ticket.placedAt) }),
          ticket.roundCount > 1 &&
            t('ticket.round', { round: ticket.round, count: ticket.roundCount }),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {allergyFlagged && (
        <p className={styles.allergy}>
          {allergy.allergens.length > 0
            ? t('ticket.allergyWith', { list: allergy.allergens.join(', ') })
            : t('ticket.allergy')}
          {ticket.allergy?.text && (
            <span className={styles.allergyNote}>{ticket.allergy.text}</span>
          )}
        </p>
      )}
      {ticket.kitchenNote && (
        <p className={styles.note}>{t('kot.note', { note: ticket.kitchenNote })}</p>
      )}
      {slip.removed && slip.removed.length > 0 && (
        <>
          <p className={styles.section}>{t('kot.removed')}</p>
          <SlipItems items={slip.removed} dishOf={dishOf} struck />
        </>
      )}
      {slip.added && slip.added.length > 0 && (
        <>
          <p className={styles.section}>{t('kot.added')}</p>
          <SlipItems items={slip.added} dishOf={dishOf} />
        </>
      )}
      {slip.kind === 'changed' && <p className={styles.section}>{t('kot.now')}</p>}
      <SlipItems items={ticket.items} dishOf={dishOf} struck={slip.kind === 'cancelled'} />
      <p className={styles.printed}>{t('kot.printed', { time: clock.dateTime(now) })}</p>
    </article>
  );
}

/** A slip's dishes: how many, the dish, its size, choices, add-ons, removals and note. */
function SlipItems({
  items,
  dishOf,
  struck = false,
}: {
  items: readonly OrderItem[];
  dishOf: (slug: string) => Dish | undefined;
  /** Not to make (cancelled, or taken off). */
  struck?: boolean;
}) {
  const t = useContent('kitchen');
  return (
    <ul className={styles.items} data-struck={struck || undefined}>
      {/* Only what's to make: what the kitchen couldn't make isn't cooked. */}
      {items
        .filter((item) => item.quantity > 0)
        .map((item, index) => {
          const view = kitchenItem(item, dishOf(item.dishSlug));
          return (
            <li key={`${item.dishSlug}-${index}`}>
              <span className={styles.qty}>{t('kot.quantity', { count: item.quantity })}</span>
              <span className={styles.item}>
                <strong>{item.name}</strong>
                {view.size && <span className={styles.small}>{view.size}</span>}
                {view.choices.map((c) => (
                  <span key={`${c.group ?? ''}${c.choice}`} className={styles.small}>
                    {c.choice}
                  </span>
                ))}
                {view.addOns.map((name) => (
                  <span key={name} className={styles.small}>
                    {t('ticket.addOn', { item: name })}
                  </span>
                ))}
                {view.removals.map((name) => (
                  <span key={name} className={styles.removal}>
                    {t('ticket.without', { item: name.toLowerCase() })}
                  </span>
                ))}
                {item.note && <span className={styles.itemNote}>{item.note}</span>}
              </span>
            </li>
          );
        })}
    </ul>
  );
}
