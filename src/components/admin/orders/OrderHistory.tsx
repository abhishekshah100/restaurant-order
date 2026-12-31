'use client';

import { useQueryClient } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { OrderHistoryResponse, OrderHistoryStatus } from '@/api/contracts';
import { branchOrderQuery, useBranchOrder, useContent, useOrderHistory } from '@/api/hooks';
import { ShellBack } from '@/components/admin/shell/ShellBack';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Chip, EmptyState, Icon, SearchField } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAddressDays } from '@/hooks/useAddressDays';
import { useAdminToken } from '@/hooks/useAdminSession';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { orderHistoryPath, ordersPath } from '@/lib/adminNav';
import type { ModeFilter } from '@/lib/adminOrders';
import { planModeFilters } from '@/lib/adminPlan';
import {
  HISTORY_OPENS_ON,
  HISTORY_PRESETS,
  lastDays,
  ORDER_HISTORY_LIMITS,
  type DayRange,
} from '@/lib/dayRange';
import { DateRangeFilter } from '../DateRangeFilter';
import { LoadFailed } from '../LoadFailed';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { OrderHistoryDays } from './OrderHistoryDays';
import { OrderHistorySummary } from './OrderHistorySummary';
import { useOrderHistoryExport } from './useOrderHistoryExport';
import cards from '../HistorySummary.module.css';
import styles from './OrderHistory.module.css';

const OrderDetailDialog = dynamic(
  () => import('./OrderDetailDialog').then((m) => m.OrderDetailDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

const STATUSES: readonly OrderHistoryStatus[] = ['all', 'completed', 'unpaid', 'cancelled'];
const parseStatus = (value: string | null): OrderHistoryStatus =>
  STATUSES.find((s) => s === value) ?? 'all';

/**
 * /admin/dashboard/orders/history/: the branch's orders over the days picked, on a page of its
 * own (today's Orders stays about today). Quick ranges (7 days to a year) or any From–To up to a
 * year, back two years. The totals are summed on the server, so a year is exact: sales, orders
 * completed and cancelled, the average bill, what's still to collect, by order type; then every
 * order under its day, newest first, 30 at a time, searchable and filtered (the filters narrow
 * the list, not the totals), with an Excel export of all of them. An order opens with
 * everything on it (an unpaid one can still be collected).
 */
export function OrderHistory() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock } = useAdminWorkspace();
  const token = useAdminToken();
  const { showToast } = useToast();
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const days = useAddressDays(today, ORDER_HISTORY_LIMITS) ?? lastDays(today, HISTORY_OPENS_ON);
  const status = parseStatus(useQueryParam('status'));
  const [typed, setTyped] = useState('');
  // Searching waits for a pause in typing (each search asks the server).
  const search = useDebouncedValue(typed.trim(), 300);
  const [mode, setMode] = useState<ModeFilter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const opened = useBranchOrder(branch.id, openId);

  /** Reads the order, then opens it (one that can't be read is said so). */
  const openOrder = async (id: string) => {
    setLoadingId(id);
    try {
      await queryClient.fetchQuery(branchOrderQuery(token, branch.id, id));
      setOpenId(id);
    } catch {
      showToast(t('adminOrders.history.openFailed'), { tone: 'error' });
    } finally {
      setLoadingId(null);
    }
  };

  const query = {
    from: days.from,
    to: days.to,
    status,
    mode,
    ...(search ? { q: search } : {}),
  };
  const history = useOrderHistory(branch.id, query);
  const pages = history.data?.pages ?? [];
  const first: OrderHistoryResponse | undefined = pages[0];
  const orders = pages.flatMap((p) => p.orders);

  const goTo = (range: DayRange, next: OrderHistoryStatus = status) =>
    router.replace(orderHistoryPath(range, next), { scroll: false });
  const dayLabel = (key: string) => clock.day(key);
  const period =
    days.from === days.to
      ? t('adminOrders.history.period.day', { date: dayLabel(days.from) })
      : t('adminOrders.history.period.range', {
          from: dayLabel(days.from),
          to: dayLabel(days.to),
        });

  const { exporting, exportAll } = useOrderHistoryExport(query, days);

  let content;
  if (first) {
    const { summary } = first;
    const filtered = search !== '' || mode !== 'all' || status !== 'all';
    const statusCount: Record<OrderHistoryStatus, number> = {
      all: summary.orders,
      completed: summary.completed,
      unpaid: summary.unpaidOrders,
      cancelled: summary.cancelled,
    };

    content = (
      <>
        <OrderHistorySummary
          summary={summary}
          period={period}
          exporting={exporting}
          onExport={() => void exportAll()}
          onUnpaid={() => goTo(days, 'unpaid')}
        />
        <p className={cards.note}>
          <Icon name="info" size="xs" />
          {t('adminOrders.history.note')}
        </p>

        <section className={styles.panel} aria-label={t('adminOrders.history.title')}>
          <div className={styles.tools}>
            <div
              className={styles.chips}
              role="group"
              aria-label={t('adminOrders.history.statuses.label')}
            >
              {STATUSES.map((s) => (
                <Chip
                  key={s}
                  pressed={status === s}
                  count={statusCount[s]}
                  onClick={() => goTo(days, s)}
                >
                  {t(`adminOrders.history.statuses.${s}`)}
                </Chip>
              ))}
            </div>
            <SearchField
              id="order-history-search"
              value={typed}
              onChange={setTyped}
              label={t('adminOrders.history.search')}
              placeholder={t('adminOrders.history.search')}
            />
            <div className={styles.chips} role="group" aria-label={t('adminOrders.modes.label')}>
              {planModeFilters(branch).map((m) => (
                <Chip key={m} pressed={mode === m} onClick={() => setMode(m)}>
                  {m === 'all' ? t('adminOrders.modes.all') : t(`modes.${m}`)}
                </Chip>
              ))}
            </div>
          </div>

          {orders.length > 0 ? (
            <>
              <OrderHistoryDays
                orders={orders}
                opening={loadingId !== null}
                onOpen={(id) => void openOrder(id)}
              />
              <div className={styles.more}>
                <span className="t-small c3">
                  {t('adminOrders.history.showing', {
                    shown: orders.length,
                    total: first.matching,
                  })}
                </span>
                {history.hasNextPage && (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={history.isFetchingNextPage}
                    onClick={() => void history.fetchNextPage()}
                  >
                    {t('adminOrders.history.more')}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              icon={filtered ? 'search' : 'receipt'}
              tone="neutral"
              title={
                filtered
                  ? t('adminOrders.history.empty.filteredTitle')
                  : t('adminOrders.history.empty.title')
              }
              className={styles.state}
            >
              {search
                ? t('adminOrders.history.empty.search', { query: search })
                : filtered
                  ? t('adminOrders.history.empty.filtered')
                  : t('adminOrders.history.empty.body')}
            </EmptyState>
          )}
        </section>

        {loadingId && <LoadingSignal />}
        {openId && opened.data && (
          <OrderDetailDialog order={opened.data} onClose={() => setOpenId(null)} />
        )}
      </>
    );
  } else if (history.isError) {
    content = (
      <LoadFailed
        busy={history.isFetching}
        onRetry={() => void history.refetch()}
        className={styles.state}
      />
    );
  } else {
    content = (
      <div
        className={styles.skeleton}
        role="status"
        aria-label={t('adminOrders.history.loading')}
      />
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <ShellBack href={ordersPath('active')} label={t('adminOrders.history.back')} />
        <h1 className={styles.title}>{t('adminOrders.history.title')}</h1>
        <p className={styles.subtitle}>{t('adminOrders.history.subtitle')}</p>
      </div>
      <DateRangeFilter
        id="order-history-days"
        planHistory
        range={days}
        today={today}
        limits={ORDER_HISTORY_LIMITS}
        fiscalYears
        presets={HISTORY_PRESETS.map((p) => ({
          days: p.days,
          label: t(`adminOrders.history.presets.${p.key}`),
        }))}
        onChange={(range) => goTo(range)}
      />
      {content}
    </div>
  );
}
