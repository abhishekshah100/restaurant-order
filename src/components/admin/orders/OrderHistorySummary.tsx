import type { OrderHistoryResponse } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { usePaymentText } from '../payments/usePaymentText';
import cards from '../HistorySummary.module.css';
import styles from './OrderHistory.module.css';

/** The days' orders added up by the server: sales, by order type, how many, what's still due. */
export function OrderHistorySummary({
  summary,
  period,
  exporting,
  onExport,
  onUnpaid,
}: {
  summary: OrderHistoryResponse['summary'];
  /** The days, in words. */
  period: string;
  exporting: boolean;
  onExport: () => void;
  /** Lists only the unpaid ones. */
  onUnpaid: () => void;
}) {
  const t = useContent('common');
  const text = usePaymentText();
  return (
    <section className={styles.summary} aria-labelledby="order-history-sales">
      <div className={cards.hero}>
        <p className={cards.eyebrow}>{period}</p>
        <h2 id="order-history-sales" className={cards.heroLabel}>
          {t('adminOrders.history.sales')}
        </h2>
        <p className={cards.bigValue}>{text.amount(summary.sales)}</p>
        <p className={cards.heroHint}>
          {t('adminOrders.history.salesHint', {
            orders: t.plural('adminOrders.history.orders', summary.orders - summary.cancelled),
          })}
        </p>
        {summary.byMode.length > 0 && (
          <div className={styles.modes}>
            {summary.byMode.map((m) => (
              <span key={m.mode}>
                {t(`modes.${m.mode}`)} <b>{text.amount(m.sales)}</b>{' '}
                <span className={styles.modeCount}>
                  ({t.plural('adminOrders.history.orders', m.orders)})
                </span>
              </span>
            ))}
          </div>
        )}
        <div className={cards.heroActions}>
          <Button
            variant="secondary"
            size="sm"
            iconStart="list"
            loading={exporting}
            disabled={summary.orders === 0}
            onClick={onExport}
          >
            {exporting ? t('adminOrders.history.exporting') : t('adminOrders.history.export')}
          </Button>
        </div>
      </div>
      <div className={styles.kpis}>
        <div className={cards.kpi}>
          <span className={cards.kpiLabel}>
            <Icon name="receipt" size="xs" />
            {t('adminOrders.history.kpis.orders')}
          </span>
          <span className={cards.kpiValue}>{summary.orders}</span>
          <span className={cards.kpiHint}>
            {t('adminOrders.history.kpis.ordersHint', {
              completed: summary.completed,
              cancelled: summary.cancelled,
            })}
            {summary.inProgress > 0 &&
              ` · ${t('adminOrders.history.kpis.inProgress', { count: summary.inProgress })}`}
          </span>
        </div>
        <div className={cards.kpi}>
          <span className={cards.kpiLabel}>
            <Icon name="tag" size="xs" />
            {t('adminOrders.history.kpis.average')}
          </span>
          <span className={cards.kpiValue}>{text.amount(summary.averageBill)}</span>
          <span className={cards.kpiHint}>{t('adminOrders.history.kpis.averageHint')}</span>
        </div>
        <button
          type="button"
          className={cx(cards.kpi, styles.kpiButton, summary.unpaid > 0 && styles.toCollect)}
          disabled={summary.unpaidOrders === 0}
          onClick={onUnpaid}
        >
          <span className={cards.kpiLabel}>
            <Icon name="cash" size="xs" />
            {t('adminOrders.history.kpis.unpaid')}
          </span>
          <span className={cards.kpiValue}>{text.amount(summary.unpaid)}</span>
          <span className={cards.kpiHint}>
            {summary.unpaidOrders > 0
              ? t.plural('adminOrders.history.kpis.unpaidHint', summary.unpaidOrders)
              : t('adminOrders.history.kpis.unpaidNone')}
          </span>
        </button>
      </div>
    </section>
  );
}
