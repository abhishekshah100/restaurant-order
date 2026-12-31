import { useContent } from '@/api/hooks';
import { SearchField, Select } from '@/components/ui';
import type { ChannelFilter } from '@/lib/adminPayments';
import { useMethodLabels } from './usePaymentText';
import own from './PaymentHistory.module.css';

const CHANNELS: readonly ChannelFilter[] = ['all', 'online', 'inPerson'];

/** Searches the days' payments and refunds, and narrows them by how they were paid. */
export function HistoryFilters({
  typed,
  onTyped: setTyped,
  channel,
  onChannel: setChannel,
  method,
  onMethod: setMethod,
  methods,
  methodLabel,
  filtered,
  onClear: clear,
}: {
  typed: string;
  onTyped: (typed: string) => void;
  channel: ChannelFilter;
  onChannel: (channel: ChannelFilter) => void;
  method: string;
  onMethod: (method: string) => void;
  /** The methods used on these days. */
  methods: readonly string[];
  methodLabel: ReturnType<typeof useMethodLabels>;
  /** Something is left out: the totals above don't follow. */
  filtered: boolean;
  onClear: () => void;
}) {
  const t = useContent('common');
  return (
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
          onChange={(event) => setChannel(CHANNELS.find((c) => c === event.target.value) ?? 'all')}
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
  );
}
