import { useContent } from '@/api/hooks';
import { Chip, Icon, SearchField } from '@/components/ui';
import { parsePaymentsView, type ChannelFilter } from '@/lib/adminPayments';
import { useMethodLabels, usePaymentText } from './usePaymentText';
import styles from './PaymentsBoard.module.css';

const CHANNELS: readonly ChannelFilter[] = ['all', 'online', 'inPerson'];

/** A view's search and filters: how it was paid, and (Refunds) what's still on its way. */
export function PaymentsTools({
  view,
  query,
  onQuery: setQuery,
  channel,
  onChannel: setChannel,
  method,
  onMethod: setMethod,
  methods,
  methodLabel,
  refunds,
}: {
  view: ReturnType<typeof parsePaymentsView>;
  query: string;
  onQuery: (query: string) => void;
  channel: ChannelFilter;
  onChannel: (channel: ChannelFilter) => void;
  method: string;
  onMethod: (method: string) => void;
  /** The methods used today. */
  methods: readonly string[];
  methodLabel: ReturnType<typeof useMethodLabels>;
  /** Today's refunds: how many are listed, what they come to and what's on its way. */
  refunds: { count: number; amount: number; pending: number };
}) {
  const t = useContent('common');
  const text = usePaymentText();
  return (
    <div className={styles.tools}>
      <SearchField
        value={query}
        onChange={setQuery}
        label={
          view === 'collect' ? t('adminPayments.search.collect') : t('adminPayments.search.ledger')
        }
        placeholder={
          view === 'collect' ? t('adminPayments.search.collect') : t('adminPayments.search.ledger')
        }
      />
      {view !== 'collect' && (
        <div className={styles.filters}>
          <div className={styles.chips} role="group" aria-label={t('adminPayments.channels.label')}>
            {CHANNELS.map((c) => (
              <Chip key={c} pressed={channel === c} onClick={() => setChannel(c)}>
                {t(`adminPayments.channels.${c}`)}
              </Chip>
            ))}
          </div>
          {methods.length > 1 && (
            <div
              className={styles.chips}
              role="group"
              aria-label={t('adminPayments.methodFilter.label')}
            >
              <Chip pressed={method === 'all'} onClick={() => setMethod('all')}>
                {t('adminPayments.methodFilter.all')}
              </Chip>
              {methods.map((m) => (
                <Chip key={m} pressed={method === m} onClick={() => setMethod(m)}>
                  {methodLabel(m)}
                </Chip>
              ))}
            </div>
          )}
        </div>
      )}
      {view === 'refunds' && refunds.count > 0 && (
        <p className={styles.refundNote}>
          <Icon name="info" size="xs" />
          {t('adminPayments.refundsSummary', {
            amount: text.amount(refunds.amount),
            pending: text.amount(refunds.pending),
          })}
        </p>
      )}
    </div>
  );
}
