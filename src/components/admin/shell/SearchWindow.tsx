'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { isBackendEnabled } from '@/api/backend';
import type { FoundBooking, FoundOrder } from '@/api/contracts';
import { useContent, useFloorPlan, useStaffSearch } from '@/api/hooks';
import { Button, Dialog, Icon, SearchField } from '@/components/ui';
import type { IconName } from '@/components/ui';
import { menuStatus } from '@/lib/adminMenu';
import { ADMIN_LINKS, navFor, orderHistoryPath, tablePath } from '@/lib/adminNav';
import { hasFeature } from '@/lib/adminPlan';
import { settingsFor } from '@/lib/adminSettings';
import { reportsFor } from '@/lib/reports';
import {
  BOOKING_FINDERS,
  INVOICE_FINDERS,
  ORDER_FINDERS,
  SEARCH_MAX,
  SEARCH_MIN,
  bookingPath,
  dishPath,
  findDishes,
  findPages,
  findTables,
  type PageFound,
} from '@/lib/staffSearch';
import { usePaymentText } from '../payments/usePaymentText';
import { usePlatformAdmin } from '../settings/usePlatformAdmin';
import { useAdminWorkspace } from './AdminWorkspace';
import styles from './SearchWindow.module.css';

/** Waits for a pause in typing before the server is asked. */
const PAUSE_MS = 300;

interface PageResult extends PageFound {
  icon: IconName;
  /** The part of the app it's in ("Settings", "Reports"); none for a page of the nav. */
  part?: string;
}

/** Every page, report and setting this person may open here. */
function usePages(): PageResult[] {
  const t = useContent('common');
  const { branch, can, isOff } = useAdminWorkspace();
  const platform = usePlatformAdmin();
  return useMemo(() => {
    const settings: Record<string, { title: string; description?: string } | undefined> =
      t.get('adminSettings.sections');
    const tabs: Record<string, string | undefined> = t.get('adminSettings.tabs');
    // What a page is about, its former name included (Staff was Shifts & attendance).
    const about: Record<string, string | undefined> = t.get('adminShell.nav.about');
    return [
      ...navFor(can, isOff).map((item) => ({
        href: item.href,
        icon: item.icon,
        name: t(`adminShell.nav.${item.id}`),
        about: about[item.id],
      })),
      ...settingsFor(can, platform, (f) => hasFeature(branch, f)).flatMap((group) =>
        group.topics.flatMap((topic) =>
          topic.pages.map((page) => ({
            href: page.href,
            icon: topic.icon,
            name: settings[page.id]?.title ?? tabs[page.id] ?? '',
            about: settings[page.id]?.description,
            part: t('adminShell.nav.settings'),
          })),
        ),
      ),
      ...reportsFor(can, branch).flatMap(({ reports }) =>
        reports.map((report) => ({
          href: report.href,
          icon: report.icon,
          name: t(`adminReports.items.${report.id}.name`),
          about: t(`adminReports.items.${report.id}.line`),
          part: t('adminShell.nav.reports'),
        })),
      ),
    ];
  }, [t, branch, can, isOff, platform]);
}

/** One answer: a link to its page, or a button that opens it here. */
function Row({
  icon,
  title,
  meta,
  side,
  href,
  onPick,
}: {
  icon: IconName;
  title: string;
  meta?: string;
  side?: string;
  href?: string;
  onPick: () => void;
}) {
  const body = (
    <>
      <span className={styles.icon} aria-hidden="true">
        <Icon name={icon} size="sm" />
      </span>
      <span className={styles.main}>
        <span className={styles.name}>{title}</span>
        {meta && <span className={styles.meta}>{meta}</span>}
      </span>
      {side && <span className={styles.side}>{side}</span>}
      <Icon name="chev" size="xs" className={styles.chevron} />
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} className={styles.row} data-found onClick={onPick}>
          {body}
        </Link>
      ) : (
        <button type="button" className={styles.row} data-found onClick={onPick}>
          {body}
        </button>
      )}
    </li>
  );
}

/** Answers of one kind under their heading; nothing without any. */
function Group({
  title,
  more,
  children,
}: {
  title: string;
  more?: ReactNode;
  children: ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <section className={styles.group} aria-label={title}>
      <p className={styles.groupTitle} aria-hidden="true">
        {title}
      </p>
      <ul>{children}</ul>
      {more}
    </section>
  );
}

/**
 * The search box's window: what's typed is looked for in this branch's tables, dishes and pages
 * (here, at once) and its orders, invoices and bookings (on the server, after a pause), each only
 * for who may open its page. Arrow keys move through the answers, Enter opens the first. When the
 * server can't be reached it says so, never "nothing found".
 */
export function SearchWindow({
  onClose,
  onOrder,
}: {
  onClose: () => void;
  onOrder: (id: string) => void;
}) {
  const t = useContent('common');
  const { branch, region, clock, can, isOff } = useAdminWorkspace();
  const text = usePaymentText();
  const pages = usePages();
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  // Ready to type: after the dialog has put the focus on its close button.
  useEffect(() => field.current?.focus(), []);

  const query = typed.trim();
  useEffect(() => {
    const id = window.setTimeout(() => setAsked(query), PAUSE_MS);
    return () => window.clearTimeout(id);
  }, [query]);

  const server = isBackendEnabled();
  const orders = server && can(...ORDER_FINDERS);
  const bookings = server && can(...BOOKING_FINDERS) && !isOff('reservations');
  const seesTables = can('orders.view');
  const seesDishes = navFor(can, isOff).some((item) => item.id === 'menu');
  const asks = (orders || bookings) && query.length >= SEARCH_MIN;

  const floors = useFloorPlan(seesTables ? branch.id : undefined).data?.floors ?? [];
  const { menu } = useBranchMenu(region);
  const search = useStaffSearch(branch.id, asks && asked.length >= SEARCH_MIN ? asked : null);
  // Only what was found for what's typed now.
  const found = asks && asked === query ? search.data : undefined;
  // Without a connection a request waits rather than fails: that's not reached either.
  const failed = asks && asked === query && !found && (search.isError || search.isPaused);
  const waiting = asks && !found && !failed;

  const tables = seesTables ? findTables(floors, query, t('adminSearch.tableWord')) : [];
  const dishes = seesDishes ? findDishes(menu?.dishes ?? [], query) : [];
  const places = findPages(pages, query);
  const count =
    tables.length +
    dishes.length +
    places.length +
    (found ? found.orders.length + found.bookings.length : 0);

  const today = clock.dayKey(new Date());
  const orderSide = (o: FoundOrder) =>
    o.status === 'cancelled'
      ? t('adminReservations.state.cancelled')
      : t(`adminSearch.payment.${o.paymentStatus}`);
  const bookingState = (b: FoundBooking) => {
    if (b.status === 'booked') return t('adminReservations.state.upcoming');
    return t(`adminReservations.state.${b.status === 'no-show' ? 'noShow' : b.status}`);
  };
  const dishSide = (status: ReturnType<typeof menuStatus>) =>
    status === 'soldOut'
      ? t('adminHome.soldOut.soldOut')
      : status === 'offToday'
        ? t('adminHome.soldOut.today')
        : undefined;

  /** What this person can look for, in words. */
  const kinds = [
    ...(seesTables ? [t('adminSearch.kinds.table')] : []),
    ...(orders
      ? [t(can(...INVOICE_FINDERS) ? 'adminSearch.kinds.orderInvoice' : 'adminSearch.kinds.order')]
      : []),
    ...(orders || bookings ? [t('adminSearch.kinds.guest')] : []),
    ...(seesDishes ? [t('adminSearch.kinds.dish')] : []),
    t('adminSearch.kinds.page'),
  ];

  const answers = () => [...(list.current?.querySelectorAll<HTMLElement>('[data-found]') ?? [])];
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const all = answers();
    const at = all.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    if (event.key === 'ArrowDown') all[Math.min(at + 1, all.length - 1)]?.focus();
    else if (at > 0) all[at - 1]?.focus();
    else field.current?.focus();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('adminSearch.title')}
      presentation="adaptive"
      className={styles.window}
    >
      <div className={styles.body} ref={list} onKeyDown={onKeyDown}>
        <SearchField
          ref={field}
          id="staff-search"
          value={typed}
          onChange={(value) => setTyped(value.slice(0, SEARCH_MAX))}
          onSubmit={() => answers()[0]?.click()}
          label={t('adminSearch.title')}
          placeholder={t('adminSearch.placeholder')}
          className={styles.field}
        />

        {!query && (
          <p className={styles.hint}>{t('adminSearch.hint', { kinds: kinds.join(', ') })}</p>
        )}

        <Group title={t('adminSearch.groups.tables')}>
          {tables.map((table) => (
            <Row
              key={table.number}
              icon="table"
              title={t('adminReservations.table', { table: table.number })}
              meta={[table.floor, t.plural('adminTables.seats', table.seats)].join(' · ')}
              href={tablePath(table.number)}
              onPick={onClose}
            />
          ))}
        </Group>

        <Group
          title={t('adminSearch.groups.orders')}
          more={
            found?.moreOrders && can('orders.view') ? (
              <Link href={orderHistoryPath()} className={styles.more} onClick={onClose}>
                {t('adminSearch.moreOrders')}
              </Link>
            ) : undefined
          }
        >
          {(found?.orders ?? []).map((o) => (
            <Row
              key={o.id}
              icon="receipt"
              title={t('adminOrders.history.row.title', { order: o.id, name: o.customerName })}
              meta={[
                text.where(o),
                clock.dateTime(o.placedAt),
                text.amount(o.total),
                ...(o.invoice ? [t('adminSearch.invoice', { number: o.invoice })] : []),
              ].join(' · ')}
              side={orderSide(o)}
              onPick={() => onOrder(o.id)}
            />
          ))}
        </Group>

        <Group
          title={t('adminSearch.groups.bookings')}
          more={
            found?.moreBookings ? (
              <Link href={ADMIN_LINKS.reservations} className={styles.more} onClick={onClose}>
                {t('adminSearch.moreBookings')}
              </Link>
            ) : undefined
          }
        >
          {(found?.bookings ?? []).map((b) => (
            <Row
              key={b.id}
              icon="calendar"
              title={t('adminOrders.history.row.title', { order: b.id, name: b.guestName })}
              meta={[
                clock.dateTime(b.at),
                t.plural('adminReservations.guests', b.partySize),
                b.tables.length === 1
                  ? t('adminReservations.table', { table: b.tables[0] })
                  : t('adminReservations.tables', { tables: b.tables.join(' + ') }),
              ].join(' · ')}
              side={bookingState(b)}
              href={bookingPath(b, clock.dayKey(b.at), today)}
              onPick={onClose}
            />
          ))}
        </Group>

        <Group title={t('adminSearch.groups.dishes')}>
          {dishes.map((dish) => (
            <Row
              key={dish.slug}
              icon="cutlery"
              title={dish.name}
              meta={menu?.getCategory(dish.categoryId)?.name}
              side={dishSide(menuStatus(dish))}
              href={dishPath(dish.name)}
              onPick={onClose}
            />
          ))}
        </Group>

        <Group title={t('adminSearch.groups.pages')}>
          {places.map((page) => (
            <Row
              key={page.href}
              icon={page.icon}
              title={page.name}
              meta={page.part}
              href={page.href}
              onPick={onClose}
            />
          ))}
        </Group>

        {failed && (
          <div className={styles.failed} role="alert">
            <p>{t('adminSearch.failed')}</p>
            <Button
              size="sm"
              variant="secondary"
              iconStart="refresh"
              loading={search.isFetching && !search.isPaused}
              onClick={() => void search.refetch()}
            >
              {t('adminSearch.retry')}
            </Button>
          </div>
        )}
        <p
          className={
            query && (waiting || (!failed && count === 0)) ? styles.hint : 'visually-hidden'
          }
          role="status"
        >
          {!query || failed
            ? ''
            : waiting
              ? t('adminSearch.searching')
              : count > 0
                ? t.plural('adminSearch.count', count)
                : query.length < SEARCH_MIN
                  ? t('adminSearch.short')
                  : t('adminSearch.none', { query })}
        </p>
      </div>
    </Dialog>
  );
}
