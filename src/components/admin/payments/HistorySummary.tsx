import { isBackendEnabled } from '@/api/backend';
import type { PaymentHistoryResponse } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { ADMIN_LINKS } from '@/lib/adminNav';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePaymentText } from './usePaymentText';
import own from './PaymentHistory.module.css';

/**
 * The days' money, as the server adds it up: net taken, then online, in person, tips, refunds and
 * cash, with invoices, the sales register and Excel.
 */
export function HistorySummary({
  summary,
  period,
  withRefunds,
  register,
  exporting,
}: {
  summary: PaymentHistoryResponse['summary'];
  /** The days, in words. */
  period: string;
  withRefunds: boolean;
  /** The sales register's file. */
  register: { busy: boolean; onDownload: () => void };
  /** Every matching line as an Excel file. */
  exporting: { busy: boolean; onExport: () => void };
}) {
  const t = useContent('common');
  const { can } = useAdminWorkspace();
  const text = usePaymentText();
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
  return (
    <section className={own.summary} aria-labelledby="history-net">
      <div className={own.summaryHead}>
        <p className={own.period}>{period}</p>
        <div className={own.actions}>
          {/* Tax invoices are the server's: the mock issues none. */}
          {isBackendEnabled() && (
            <Button variant="secondary" size="sm" iconStart="receipt" href={ADMIN_LINKS.invoices}>
              {t('adminInvoices.link')}
            </Button>
          )}
          {/* The register is for tax filing: also for cash reviewers, without the sales report. */}
          {isBackendEnabled() && can('reports.view', 'cash.review') && (
            <Button
              variant="secondary"
              size="sm"
              iconStart="receipt"
              loading={register.busy}
              aria-label={t('adminPayments.history.registerLabel')}
              onClick={register.onDownload}
            >
              {t('adminPayments.history.register')}
            </Button>
          )}
          {!summary.cashHidden && (
            <Button
              variant="secondary"
              size="sm"
              iconStart="list"
              loading={exporting.busy}
              aria-label={t('adminPayments.history.exportLabel')}
              onClick={exporting.onExport}
            >
              {exporting.busy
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
  );
}
