import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { DateInput } from '@/components/admin/DateInput';
import { Icon, Input, Textarea } from '@/components/ui';
import { InfoTip } from '../inventory/InfoTip';
import { ProofPicker } from '../payments/ProofPicker';
import type { useProofPhotos } from '../payments/useProofPhotos';
import styles from './Purchasing.module.css';

/** The bill's photo, among the photos being added. */
export const BILL_PHOTO = 'invoice';

/** The supplier's bill as typed. */
export interface BillDraft {
  number: string;
  note: string;
  total: string;
  dueOn: string;
}
export const EMPTY_BILL: BillDraft = { number: '', note: '', total: '', dueOn: '' };

/** The supplier's bill: a photo first, its number and a note if wanted. */
export function ReceiveBill({
  bill,
  onBill,
  billed,
  totalWrong,
  photos,
}: {
  bill: BillDraft;
  onBill: (change: Partial<BillDraft>) => void;
  /** Deliveries are bills to pay here: what the bill says in all, and by when. */
  billed: boolean;
  /** Saving was tried with a total that isn't an amount. */
  totalWrong: boolean;
  photos: ReturnType<typeof useProofPhotos>;
}) {
  const t = useContent('common');
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <section className={styles.billBox}>
      <span className={styles.blockTitle}>
        {t('adminPurchasing.receive.billTitle')}
        <InfoTip label={t('adminInventory.tips.label')}>{t('adminPurchasing.tips.bill')}</InfoTip>
      </span>
      <span className={styles.muted}>{t('adminPurchasing.receive.billHint')}</span>
      <ProofPicker
        id="grn-photo"
        photos={photos.photosOf(BILL_PHOTO)}
        onAdd={(files) => photos.add(BILL_PHOTO, files.slice(0, 1))}
        onRemove={(photoId) => photos.remove(BILL_PHOTO, photoId)}
        label={t('adminPurchasing.receive.photoLabel')}
        max={1}
      />
      {billed && (
        <div className={styles.billRow}>
          <Input
            id="grn-bill-total"
            label={t('adminPurchasing.receive.billTotal')}
            optional
            inputMode="decimal"
            autoComplete="off"
            maxLength={10}
            hint={t('adminPurchasing.receive.billTotalHint')}
            value={bill.total}
            error={totalWrong ? t('adminPurchasing.receive.billTotalError') : undefined}
            onChange={(event) => onBill({ total: event.target.value.replace(/[^\d.]/g, '') })}
          />
          <DateInput
            id="grn-due"
            label={t('adminPurchasing.receive.dueOn')}
            optional
            hint={t('adminPurchasing.receive.dueOnHint')}
            value={bill.dueOn}
            onChange={(event) => onBill({ dueOn: event.target.value })}
          />
        </div>
      )}
      <button
        type="button"
        className={styles.moreToggle}
        aria-expanded={moreOpen}
        onClick={() => setMoreOpen(!moreOpen)}
      >
        <Icon name={moreOpen ? 'chevd' : 'chev'} size="xs" />
        {t('adminPurchasing.receive.billMore')}
      </button>
      {moreOpen && (
        <>
          <Input
            id="grn-invoice"
            label={t('adminPurchasing.receive.invoice')}
            optional
            maxLength={40}
            value={bill.number}
            onChange={(event) => onBill({ number: event.target.value })}
          />
          <Textarea
            id="grn-note"
            label={t('adminInventory.entry.note')}
            optional
            rows={2}
            maxLength={300}
            value={bill.note}
            onChange={(event) => onBill({ note: event.target.value })}
          />
        </>
      )}
    </section>
  );
}
