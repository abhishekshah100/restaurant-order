'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PaymentHistoryResponse } from '@/api/contracts';
import { api } from '@/api/endpoints';
import { useContent, usePaymentHistory } from '@/api/hooks';
import { ShellBack } from '@/components/admin/shell/ShellBack';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Chip, EmptyState } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAddressDays } from '@/hooks/useAddressDays';
import { useAdminToken } from '@/hooks/useAdminSession';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { paymentHistoryPath, paymentsPath } from '@/lib/adminNav';
import type { ChannelFilter } from '@/lib/adminPayments';
import { hasFeature } from '@/lib/adminPlan';
import {
  HISTORY_OPENS_ON,
  HISTORY_PRESETS,
  lastDays,
  PAYMENT_HISTORY_LIMITS,
  type DayRange,
} from '@/lib/dayRange';
import { downloadFile } from '@/lib/saveFile';
import { DateRangeFilter } from '../DateRangeFilter';
import { LoadFailed } from '../LoadFailed';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { HistoryDays } from './HistoryDays';
import { HistoryFilters } from './HistoryFilters';
import { HistorySummary } from './HistorySummary';
import { MethodBreakdown } from './MethodBreakdown';
import { moneyLines, useAllPayments } from './historyLines';
import { useLedgerExport } from './paymentsExport';
import { useMethodLabels } from './usePaymentText';
import own from './PaymentHistory.module.css';
import styles from './PaymentsBoard.module.css';

const NO_METHODS: readonly { method: string; channel: 'online' | 'inPerson' }[] = [];
const VIEWS = ['transactions', 'refunds'] as const;
type View = (typeof VIEWS)[number];

// The order pop-up (the Payments page's, to look at and print): downloaded the first time an
// entry is opened, the order read then.
const OrderBill = dynamic(() => import('../audit/AuditBill').then((m) => m.AuditBill), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/**
 * /admin/dashboard/payments/history/: the branch's money over the days picked, on a page of its
 * own (today's Payments stays about today). Quick ranges (7 days to a year) or any From–To up to
 * a year, back two years. A light summary the server adds up (exact over a year): net taken,
 * then online, in person, tips, refunds, cash taken; Excel. Then All or Refunds, a search with
 * Paid and Method as two drop-downs (the filters narrow the list, not the totals), and every
 * payment and refund newest first, under its day with the day's count and total, 50 at a time;
 * by payment method beside it (two methods with one name say how they were paid). An entry opens
 * its order in the Payments page's pop-up (items, bill, payments and refunds, Print). Someone
 * counting the open drawer blind gets the sums without cash, no day totals and no Excel.
 */
export function PaymentHistory() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock, filePrefix } = useAdminWorkspace();
  const token = useAdminToken();
  const [registerBusy, setRegisterBusy] = useState(false);
  const { showToast } = useToast();
  const exportLedger = useLedgerExport();
  const allPayments = useAllPayments();
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const days = useAddressDays(today, PAYMENT_HISTORY_LIMITS) ?? lastDays(today, HISTORY_OPENS_ON);
  const view: View = useQueryParam('view') === 'refunds' ? 'refunds' : 'transactions';
  const [typed, setTyped] = useState('');
  // Searching waits for a pause in typing (each search asks the server); an emptied box doesn't.
  const paused = useDebouncedValue(typed.trim(), 300);
  const search = typed.trim() ? paused : '';
  const [channel, setChannel] = useState<ChannelFilter>('all');
  const [method, setMethod] = useState('all');
  const [exporting, setExporting] = useState(false);
  // The order whose entry was tapped (its pop-up open).
  const [openOrder, setOpenOrder] = useState<string | null>(null);

  const query = {
    from: days.from,
    to: days.to,
    kind: view === 'refunds' ? ('refunds' as const) : ('all' as const),
    channel,
    ...(method !== 'all' ? { method } : {}),
    ...(search ? { q: search } : {}),
  };
  const history = usePaymentHistory(branch.id, query);
  const pages = history.data?.pages ?? [];
  const first: PaymentHistoryResponse | undefined = pages[0];
  const lines = moneyLines(pages, history.hasNextPage);
  const methodLabel = useMethodLabels(first?.summary.byMethod ?? NO_METHODS);

  const goTo = (range: DayRange, next: View = view) =>
    router.replace(paymentHistoryPath(range, next), { scroll: false });
  const dayLabel = (key: string) => clock.day(key);
  const period =
    days.from === days.to
      ? t('adminPayments.history.period.day', { date: dayLabel(days.from) })
      : t('adminPayments.history.period.range', {
          from: dayLabel(days.from),
          to: dayLabel(days.to),
        });

  /** Every matching transaction, a thousand at a time, into one Excel file. */
  const exportAll = async () => {
    setExporting(true);
    try {
      const all = await allPayments(branch.id, query);
      exportLedger(all, days.from === days.to ? days.from : `${days.from}_${days.to}`);
    } catch {
      showToast(t('adminPayments.failed'), { tone: 'error' });
    } finally {
      setExporting(false);
    }
  };

  /** The sales register (every tax invoice and credit note on these days) as a CSV file. */
  const downloadRegister = async () => {
    if (!token || registerBusy) return;
    setRegisterBusy(true);
    try {
      const blob = await api.salesRegister(token, branch.id, { from: days.from, to: days.to });
      downloadFile(
        new Blob([blob], { type: 'text/csv' }),
        `${filePrefix} - Sales register ${days.from} to ${days.to}.csv`,
      );
    } catch {
      showToast(t('adminPayments.history.registerFailed'), { tone: 'error' });
    } finally {
      setRegisterBusy(false);
    }
  };

  let content;
  if (first) {
    const { summary } = first;
    // Refunds where the package has them, or the days had some (from before it changed).
    const withRefunds = hasFeature(branch, 'refunds') || summary.refundCount > 0;
    const methods = summary.byMethod
      .filter((m) => m.count > 0)
      .map((m) => m.method)
      .filter((m, i, all) => all.indexOf(m) === i);
    const filtered = search !== '' || method !== 'all' || channel !== 'all';
    const clear = () => {
      setTyped('');
      setChannel('all');
      setMethod('all');
    };

    content = (
      <>
        <HistorySummary
          summary={summary}
          period={period}
          withRefunds={withRefunds}
          register={{ busy: registerBusy, onDownload: () => void downloadRegister() }}
          exporting={{ busy: exporting, onExport: () => void exportAll() }}
        />

        <div className={styles.columns}>
          <section className={styles.panel} aria-label={t(`adminPayments.history.views.${view}`)}>
            <div
              className={own.views}
              role="group"
              aria-label={t('adminPayments.history.views.label')}
            >
              {VIEWS.filter((v) => v !== 'refunds' || withRefunds).map((v) => (
                <Chip
                  key={v}
                  pressed={view === v}
                  count={
                    v === 'refunds' ? summary.refundCount : summary.payments + summary.refundCount
                  }
                  onClick={() => goTo(days, v)}
                >
                  {t(`adminPayments.history.views.${v}`)}
                </Chip>
              ))}
            </div>
            <HistoryFilters
              typed={typed}
              onTyped={setTyped}
              channel={channel}
              onChannel={setChannel}
              method={method}
              onMethod={setMethod}
              methods={methods}
              methodLabel={methodLabel}
              filtered={filtered}
              onClear={clear}
            />
            <div className={styles.body}>
              {lines.length > 0 ? (
                <>
                  <HistoryDays
                    lines={lines}
                    cashHidden={summary.cashHidden === true}
                    onOpenOrder={setOpenOrder}
                  />
                  <div className={own.more}>
                    <span className="t-small c3">
                      {t('adminPayments.history.showing', {
                        shown: lines.length,
                        total: first.matching + (first.advances?.length ?? 0),
                      })}
                    </span>
                    {history.hasNextPage && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={history.isFetchingNextPage}
                        onClick={() => void history.fetchNextPage()}
                      >
                        {t('adminPayments.history.more')}
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <EmptyState
                  icon={filtered ? 'search' : view === 'refunds' ? 'refresh' : 'receipt'}
                  tone="neutral"
                  title={
                    filtered
                      ? t('adminPayments.empty.searchTitle')
                      : view === 'refunds'
                        ? t('adminPayments.empty.refundsTitle')
                        : t('adminPayments.empty.transactionsTitle')
                  }
                  className={styles.state}
                  actions={
                    filtered ? (
                      <Button variant="secondary" size="sm" onClick={clear}>
                        {t('adminPayments.history.clear')}
                      </Button>
                    ) : undefined
                  }
                >
                  {search
                    ? t('adminPayments.empty.search', { query: search })
                    : view === 'refunds'
                      ? t('adminPayments.empty.refunds')
                      : t('adminPayments.empty.transactions')}
                </EmptyState>
              )}
            </div>
          </section>
          <aside className={styles.side}>
            <MethodBreakdown
              day={{
                byMethod: summary.byMethod,
                cashInDrawer: summary.cashTaken,
                cashHidden: summary.cashHidden,
              }}
              live={days.to === today}
            />
          </aside>
        </div>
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
        aria-label={t('adminPayments.history.loading')}
      >
        <span />
        <span />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.historyHead}>
        <ShellBack href={paymentsPath()} label={t('adminPayments.history.back')} />
        <h1 className={styles.historyTitle}>{t('adminPayments.history.title')}</h1>
        <p className="t-small c2">{t('adminPayments.history.subtitle')}</p>
      </div>
      <section className={own.days} aria-label={t('adminPayments.history.days')}>
        <DateRangeFilter
          id="payment-history-days"
          planHistory
          range={days}
          today={today}
          limits={PAYMENT_HISTORY_LIMITS}
          fiscalYears
          presets={HISTORY_PRESETS.map((p) => ({
            days: p.days,
            label: t(`adminPayments.history.presets.${p.key}`),
          }))}
          onChange={(range) => goTo(range)}
        />
      </section>
      {content}
      {openOrder && <OrderBill orderId={openOrder} onClose={() => setOpenOrder(null)} />}
    </div>
  );
}
