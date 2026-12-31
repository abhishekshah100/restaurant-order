import { useContent } from '@/api/hooks';
import { DateInput } from '@/components/admin/DateInput';
import { Icon, Input, Textarea } from '@/components/ui';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './Purchasing.module.css';

const ISO_DAY = (d: Date) => d.toISOString().slice(0, 10);

/** When it's due (Today, Tomorrow or a date), a note, and under More options the tax. */
export function OrderWhen({
  expectedOn,
  onExpectedOn: setExpectedOn,
  note,
  onNote: setNote,
  more,
  onMore: setMore,
  tax,
  onTax: setTax,
  taxBad,
}: {
  expectedOn: string;
  onExpectedOn: (day: string) => void;
  note: string;
  onNote: (note: string) => void;
  more: boolean;
  onMore: (more: boolean) => void;
  tax: string;
  onTax: (tax: string) => void;
  taxBad: boolean;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const today = clock.dayKey(new Date());
  const tomorrow = ISO_DAY(new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000));
  return (
    <section className={styles.editorBlock}>
      <span className={styles.blockTitle}>{t('adminPurchasing.orders.whenQuestion')}</span>
      <div className={styles.dayChips}>
        {(
          [
            { key: 'today', day: today },
            { key: 'tomorrow', day: tomorrow },
          ] as const
        ).map(({ key, day }) => (
          <button
            key={key}
            type="button"
            className={styles.dayChip}
            aria-pressed={expectedOn === day}
            onClick={() => setExpectedOn(expectedOn === day ? '' : day)}
          >
            {t(`adminPurchasing.orders.days.${key}`)}
          </button>
        ))}
        <DateInput
          id="po-expected"
          label={t('adminPurchasing.orders.days.pick')}
          hideLabel
          className={styles.dayPick}
          value={expectedOn}
          onChange={(event) => setExpectedOn(event.target.value)}
        />
      </div>
      <Textarea
        id="po-note"
        label={t('adminPurchasing.orders.noteLabel')}
        optional
        rows={2}
        maxLength={300}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <button
        type="button"
        className={styles.moreToggle}
        aria-expanded={more}
        onClick={() => setMore(!more)}
      >
        <Icon name={more ? 'chevd' : 'chev'} size="xs" />
        {t('adminPurchasing.orders.moreOptions')}
      </button>
      {more && (
        <Input
          id="po-tax"
          label={t('adminPurchasing.orders.taxAll')}
          hint={t('adminPurchasing.orders.taxAllHint')}
          optional
          inputMode="decimal"
          value={tax}
          error={taxBad ? t('adminPurchasing.orders.taxError') : undefined}
          onChange={(e) => setTax(e.target.value)}
        />
      )}
    </section>
  );
}
