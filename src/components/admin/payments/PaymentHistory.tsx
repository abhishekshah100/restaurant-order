'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { api } from '@/api/endpoints';
import { useAdminToken } from '@/hooks/useAdminSession';
import type { PaymentHistoryResponse } from '@/api/contracts';
import { useContent, usePaymentHistory } from '@/api/hooks';
import { Button, Chip, EmptyState, Icon, SearchField, Select } from '@/components/ui';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { useToast } from '@/context/ToastContext';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { paymentHistoryPath, paymentsPath } from '@/lib/adminNav';
import { hasFeature } from '@/lib/adminPlan';
import type { ChannelFilter } from '@/lib/adminPayments';
import {
  PAYMENT_HISTORY_LIMITS,
  groupByDay,
  parseDayRange,
  shiftDay,
  type DayRange,
} from '@/lib/dayRange';
import { DateRangeFilter } from '../DateRangeFilter';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { moneyLines, useAllPayments } from './historyLines';
import { LedgerRow } from './LedgerRow';
import { MethodBreakdown } from './MethodBreakdown';
import { INVOICES_PATH } from './InvoiceList';
import { useLedgerExport } from './paymentsExport';
import { useMethodLabels, usePaymentText } from './usePaymentText';
import styles from './PaymentsBoard.module.css';
import own from './PaymentHistory.module.css';
import { downloadFile } from '@/lib/saveFile';
import { ShellBack } from '@/components/admin/shell/ShellBack';

const CHANNELS: readonly ChannelFilter[] = ['all', 'online', 'inPerson'];
const NO_METHODS: readonly { method: string; channel: 'online' | 'inPerson' }[] = [];
const VIEWS = ['transactions', 'refunds'] as const;
type View = (typeof VIEWS)[number];
/** Without days in the address: the last week, today included. */
const DEFAULT_DAYS = 7;
const PRESETS = [
  { days: 7, key: 'week' },
  { days: 30, key: 'month' },
  { days: 91, key: 'quarter' },
  { days: 182, key: 'half' },
  { days: 365, key: 'year' },
] as const;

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
  const { branch, clock, can, filePrefix } = useAdminWorkspace();
  const token = useAdminToken();
  const [registerBusy, setRegisterBusy] = useState(false);
  const { showToast } = useToast();
  const text = usePaymentText();
  const exportLedger = useLedgerExport();
  const allPayments = useAllPayments();
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const fromParam = useQueryParam('from');
  const toParam = useQueryParam('to');
  const days: DayRange =
    fromParam || toParam
      ? parseDayRange(fromParam, toParam, today, PAYMENT_HISTORY_LIMITS)
      : { from: shiftDay(today, -(DEFAULT_DAYS - 1)), to: today };
  const view: View = useQueryParam('view') === 'refunds' ? 'refunds' : 'transactions';
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [channel, setChannel] = useState<ChannelFilter>('all');
  const [method, setMethod] = useState('all');
  const [exporting, setExporting] = useState(false);
  // The order whose entry was tapped (its pop-up open).
  const [openOrder, setOpenOrder] = useState<string | null>(null);

  // Searching waits for a pause in typing (each search asks the server).
  useEffect(() => {
    const id = window.setTimeout(() => setSearch(typed.trim()), 300);
    return () => window.clearTimeout(id);
  }, [typed]);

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
      setSearch('');
      setChannel('all');
      setMethod('all');
    };
    const small: { key: string; label: string; value: string; tone?: string }[] = [
      {
        key: 'online',
        label: t('adminPayments.history.online'),
        value: text.amount(summary.online),
      },
      {
        key: 'inPerson',
        label: t(
          summary.cashHidden ? 'adminPayments.noCash.inPerson' : 'adminPayments.history.inPerson',
        ),
        value: text.amount(summary.inPerson),
      },
      { key: 'tips', label: t('adminPayments.history.tips'), value: text.amount(summary.tips) },
      ...(withRefunds
        ? [
            {
              key: 'refunds',
              label: t('adminPayments.history.refunds'),
              value: text.amount(summary.refunds),
              tone: summary.refunds > 0 ? own.refunds : undefined,
            },
          ]
        : []),
      ...(summary.waived > 0
        ? [
            {
              key: 'left',
              label: t('adminPayments.history.left'),
              value: text.amount(summary.waived),
            },
          ]
        : []),
      ...(summary.cashHidden
        ? []
        : [
            {
              key: 'cash',
              label: t('adminPayments.history.cash'),
              value: text.amount(summary.cashTaken),
            },
          ]),
    ];
    // Newest first, each day under its heading with what's listed that day.
    const byDay = groupByDay(lines, (l) => clock.dayKey(l.at));

    content = (
      <>
        <section className={own.summary} aria-labelledby="history-net">
          <div className={own.summaryHead}>
            <p className={own.period}>{period}</p>
            <div className={own.actions}>
              {/* Tax invoices are the server's: the mock issues none. */}
              {isBackendEnabled() && (
                <Button variant="secondary" size="sm" iconStart="receipt" href={INVOICES_PATH}>
                  {t('adminInvoices.link')}
                </Button>
              )}
              {/* The register is for tax filing: also for cash reviewers, without the sales report. */}
              {isBackendEnabled() && can('reports.view', 'cash.review') && (
                <Button
                  variant="secondary"
                  size="sm"
                  iconStart="receipt"
                  loading={registerBusy}
                  aria-label={t('adminPayments.history.registerLabel')}
                  onClick={() => void downloadRegister()}
                >
                  {t('adminPayments.history.register')}
                </Button>
              )}
              {!summary.cashHidden && (
                <Button
                  variant="secondary"
                  size="sm"
                  iconStart="list"
                  loading={exporting}
                  aria-label={t('adminPayments.history.exportLabel')}
                  onClick={() => void exportAll()}
                >
                  {exporting
                    ? t('adminPayments.history.exporting')
                    : t('adminPayments.history.export')}
                </Button>
              )}
            </div>
          </div>
          <div className={own.net}>
            <h2 id="history-net" className={own.netLabel}>
              {t(summary.cashHidden ? 'adminPayments.noCash.net' : 'adminPayments.history.net')}
            </h2>
            <p className={own.netValue}>{text.amount(summary.net)}</p>
            <p className={own.netHint}>
              {summary.cashHidden
                ? t('adminPayments.noCash.hint')
                : t('adminPayments.history.netHint', {
                    collected: text.amount(summary.collected),
                    refunds: text.amount(summary.refunds),
                    payments: t.plural('adminPayments.history.payments', summary.payments),
                  })}
            </p>
          </div>
          <dl className={own.small}>
            {small.map((s) => (
              <div key={s.key} className={own.item}>
                <dt>{s.label}</dt>
                <dd className={s.tone}>{s.value}</dd>
              </div>
            ))}
          </dl>
          {summary.refundsPending > 0 && (
            <p className={own.pending}>
              <Icon name="clock" size="xs" />
              {t('adminPayments.history.refundsHint', {
                pending: text.amount(summary.refundsPending),
              })}
            </p>
          )}
        </section>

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
            <div className={own.tools}>
              <SearchField
                value={typed}
                onChange={setTyped}
                label={t('adminPayments.search.ledger')}
                placeholder={t('adminPayments.search.ledger')}
              />
              <div className={own.selects}>
                <Select
                  id="history-channel"
                  label={t('adminPayments.channels.label')}
                  hideLabel
                  value={channel}
                  onChange={(event) =>
                    setChannel(CHANNELS.find((c) => c === event.target.value) ?? 'all')
                  }
                >
                  {CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c === 'all'
                        ? t('adminPayments.history.channelAll')
                        : t(`adminPayments.channels.${c}`)}
                    </option>
                  ))}
                </Select>
                {methods.length > 1 && (
                  <Select
                    id="history-method"
                    label={t('adminPayments.methodFilter.label')}
                    hideLabel
                    value={method}
                    onChange={(event) => setMethod(event.target.value)}
                  >
                    <option value="all">{t('adminPayments.history.methodAll')}</option>
                    {methods.map((m) => (
                      <option key={m} value={m}>
                        {methodLabel(m)}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
              {filtered && (
                <p className={own.filterNote}>
                  <span>{t('adminPayments.history.totalsNote')}</span>
                  <button type="button" className={own.clear} onClick={clear}>
                    {t('adminPayments.history.clear')}
                  </button>
                </p>
              )}
            </div>
            <div className={styles.body}>
              {lines.length > 0 ? (
                <>
                  {byDay.map(({ day, items }) => {
                    const net = items.reduce(
                      (sum, l) => sum + (l.kind === 'refund' ? -l.amount : l.amount),
                      0,
                    );
                    const count = t.plural(
                      'adminPayments.history.payments',
                      items.filter((l) => l.kind === 'payment').length,
                    );
                    return (
                      <section key={day} className={own.day} aria-label={dayLabel(day)}>
                        <h3 className={own.dayHead}>
                          <span>{dayLabel(day)}</span>
                          <span className={own.dayTotal}>
                            {summary.cashHidden
                              ? count
                              : t('adminPayments.history.dayLine', {
                                  count,
                                  amount: text.amount(net),
                                })}
                          </span>
                        </h3>
                        <ul className={styles.ledger}>
                          {items.map((line) => (
                            <LedgerRow
                              key={line.id}
                              entry={line}
                              onOpen={
                                line.bookingAdvance ? undefined : () => setOpenOrder(line.order.id)
                              }
                            />
                          ))}
                        </ul>
                      </section>
                    );
                  })}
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
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('adminHome.error.title')}
        className={styles.state}
        actions={
          <Button
            iconStart="refresh"
            loading={history.isFetching}
            onClick={() => void history.refetch()}
          >
            {t('adminHome.error.retry')}
          </Button>
        }
      >
        {t('adminHome.error.body')}
      </EmptyState>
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
          presets={PRESETS.map((p) => ({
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
