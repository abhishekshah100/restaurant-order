import type { ClientDetail, PackagePlan } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsParts';
import { Input } from '@/components/ui';
import { listPriceOf, priceOf, rupees, type ClientDraft } from '@/lib/platform';
import styles from './Platform.module.css';

/** What the client pays: the package's price with its add-ons, or one agreed with them. */
export function ClientPriceCard({
  client,
  pkg,
  draft,
  set,
}: {
  client: ClientDetail;
  /** The package chosen now. */
  pkg: PackagePlan | undefined;
  draft: ClientDraft;
  set: (patch: Partial<ClientDraft>) => void;
}) {
  const t = useContent('common');
  const price = priceOf(draft.price);
  const packagePrice = pkg ? listPriceOf(pkg, draft.billingCycle, client.usage.branches) : null;
  // With the add-ons it has, each at its price per term when added.
  const addonsPrice = client.addons.reduce(
    (sum, a) =>
      sum +
      a.quantity * ((draft.billingCycle === 'yearly' ? a.prices.yearly : a.prices.halfYearly) ?? 0),
    0,
  );
  const listPrice = packagePrice === null ? null : packagePrice + addonsPrice;
  return (
    <SettingsCard title={t('platform.price.title')} hint={t('platform.price.hint')}>
      <p className={styles.muted}>
        {packagePrice === null || listPrice === null
          ? t('platform.price.listOnRequest')
          : addonsPrice > 0
            ? t('platform.price.listWithAddons', {
                package: rupees(packagePrice),
                addons: rupees(addonsPrice),
                price: rupees(listPrice),
              })
            : t('platform.price.list', { price: rupees(listPrice) })}
      </p>
      <div className={styles.fields}>
        <Input
          id="client-price"
          inputMode="numeric"
          label={t('platform.price.custom')}
          hint={t('platform.price.customHint')}
          error={Number.isNaN(price) ? t('platform.price.invalid') : undefined}
          value={draft.price}
          onChange={(event) => set({ price: event.target.value })}
        />
        <Input
          id="client-price-note"
          label={t('platform.price.note')}
          hint={t('platform.price.noteHint')}
          maxLength={120}
          value={draft.priceNote}
          onChange={(event) => set({ priceNote: event.target.value })}
        />
      </div>
      {(price ?? listPrice) !== null && !Number.isNaN(price) && (
        <p className={styles.entryHead}>
          {t('platform.price.pays', { price: rupees((price ?? listPrice) as number) })}
        </p>
      )}
    </SettingsCard>
  );
}
