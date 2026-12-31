import { useContent } from '@/api/hooks';
import { Button, Icon, Input, Textarea } from '@/components/ui';
import type { Supplier } from '@/types/purchasing';
import { useSupplierDetails } from './useSupplierDetails';
import styles from './Purchasing.module.css';

/** Details: name and phone first, the rest under "More details", archive at the bottom. */
export function SupplierDetails({
  supplier,
  manage,
  details,
  canCopy,
  onCopy,
}: {
  supplier: Supplier | undefined;
  /** May change it. */
  manage: boolean;
  details: ReturnType<typeof useSupplierDetails>;
  /** There are other branches to add it to. */
  canCopy: boolean;
  onCopy: () => void;
}) {
  const t = useContent('common');
  const {
    form,
    setForm,
    field,
    detailError,
    clearRefused,
    dialCode,
    moreDetails,
    setMoreDetails,
    confirmArchive,
    archiveSupplier,
    archiving,
  } = details;
  return (
    <section className={styles.editorBlock}>
      <Input
        id="sup-name"
        label={t('adminPurchasing.suppliers.name')}
        placeholder={t('adminPurchasing.suppliers.namePlaceholder')}
        maxLength={80}
        value={form.name}
        error={detailError('name', t('adminPurchasing.suppliers.errors.name'))}
        onChange={field('name')}
        disabled={!manage}
      />
      <Input
        id="sup-phone"
        type="tel"
        label={t('adminPurchasing.suppliers.phone')}
        hint={t('adminPurchasing.suppliers.phoneHint', { dialCode })}
        optional
        maxLength={20}
        value={form.phone ?? ''}
        error={detailError('phone', t('adminPurchasing.suppliers.errors.phone', { dialCode }))}
        onChange={field('phone')}
        disabled={!manage}
      />
      <Input
        id="sup-contact"
        label={t('adminPurchasing.suppliers.contact')}
        optional
        maxLength={80}
        value={form.contactName ?? ''}
        onChange={field('contactName')}
        disabled={!manage}
      />
      <button
        type="button"
        className={styles.moreToggle}
        aria-expanded={moreDetails}
        onClick={() => setMoreDetails(!moreDetails)}
      >
        <Icon name={moreDetails ? 'chevd' : 'chev'} size="xs" />
        {t('adminPurchasing.suppliers.moreDetails')}
      </button>
      {moreDetails && (
        <>
          <div className={styles.extraRow}>
            <Input
              id="sup-email"
              type="email"
              label={t('adminPurchasing.suppliers.email')}
              optional
              maxLength={254}
              value={form.email ?? ''}
              error={detailError('email', t('adminPurchasing.suppliers.errors.email'))}
              onChange={field('email')}
              disabled={!manage}
            />
            <Input
              id="sup-tax"
              label={t('adminPurchasing.suppliers.taxId')}
              optional
              maxLength={20}
              value={form.taxId ?? ''}
              onChange={field('taxId')}
              disabled={!manage}
            />
            <Input
              id="sup-terms"
              label={t('adminPurchasing.suppliers.terms')}
              optional
              inputMode="numeric"
              value={form.paymentTermsDays !== undefined ? String(form.paymentTermsDays) : ''}
              error={detailError('paymentTermsDays', t('adminPurchasing.suppliers.errors.terms'))}
              onChange={(event) => {
                clearRefused('paymentTermsDays');
                const value = event.target.value.replace(/\D/g, '');
                setForm((f) => {
                  const { paymentTermsDays: _, ...rest } = f;
                  return value ? { ...rest, paymentTermsDays: Number(value) } : rest;
                });
              }}
              disabled={!manage}
            />
          </div>
          <Textarea
            id="sup-address"
            label={t('adminPurchasing.suppliers.address')}
            optional
            rows={2}
            maxLength={300}
            value={form.address ?? ''}
            onChange={field('address')}
            disabled={!manage}
          />
          <Textarea
            id="sup-notes"
            label={t('adminInventory.entry.note')}
            optional
            rows={2}
            maxLength={300}
            value={form.notes ?? ''}
            onChange={field('notes')}
            disabled={!manage}
          />
        </>
      )}
      {!supplier && <p className={styles.note}>{t('adminPurchasing.suppliers.nextHint')}</p>}
      {supplier && manage && canCopy && (
        <Button
          variant="secondary"
          size="sm"
          iconStart="plus"
          className={styles.addExtra}
          onClick={onCopy}
        >
          {t('adminPurchasing.suppliers.copy')}
        </Button>
      )}
      {supplier && manage && (
        <Button
          variant={confirmArchive ? 'primary' : 'ghost'}
          size="sm"
          iconStart="trash"
          className={styles.addExtra}
          loading={archiving}
          onClick={archiveSupplier}
        >
          {confirmArchive
            ? t('adminPurchasing.suppliers.confirmArchive')
            : t('adminPurchasing.suppliers.archive')}
        </Button>
      )}
    </section>
  );
}
