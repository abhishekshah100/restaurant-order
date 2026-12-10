'use client';

import { useMemo } from 'react';
import { useBranch, useContent } from '@/api/hooks';
import { numberLocale } from '@/lib/money';

/**
 * Words that differ by region, for `{placeholders}` in global copy: the currency's spoken name
 * ("rupees"), the tax invoice ("GST invoice", "VAT invoice") and how the printed bill can be
 * paid, listed the branch's way ("card, UPI or cash"), and how a guest can pay their own bill
 * from their phone ("eSewa, Khalti or card"): never a method the branch doesn't take.
 */
export type RegionCopy = {
  currencyName: string;
  taxInvoice: string;
  paymentMethods: string;
  onlineMethods: string;
};

/** Ways a guest pays their own bill online that have a short name for a sentence. */
const NAMED_ONLINE = ['upi', 'card', 'esewa', 'khalti', 'fonepay'] as const;
const isNamedOnline = (id: string): id is (typeof NAMED_ONLINE)[number] =>
  (NAMED_ONLINE as readonly string[]).includes(id);

export function useRegionCopy(): RegionCopy {
  const branch = useBranch();
  const common = useContent('common');
  const t = useContent('service');
  return useMemo(() => {
    const list = new Intl.ListFormat(numberLocale(branch), { type: 'disjunction' });
    return {
      currencyName: common(`currencyNames.${branch.currency.nameKey}`),
      taxInvoice: t(`region.taxInvoice.${branch.tax.invoiceKey}`),
      paymentMethods: list.format(branch.payments.atTable.map((m) => t(`region.atTable.${m}`))),
      onlineMethods: list.format(
        branch.payments.bill
          .map((o) => o.id)
          .filter(isNamedOnline)
          .map((id) => t(`region.atTable.${id}`)),
      ),
    };
  }, [branch, common, t]);
}
