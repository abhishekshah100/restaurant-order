'use client';

import { useContent } from '@/api/hooks';
import { Input, Select } from '@/components/ui';
import { formatRate, calculateBill } from '@/lib/pricing';
import {
  prefixSharedWith,
  splitRate,
  taxErrors,
  taxNameKey,
  taxWording,
  withTax,
  type SettingsError,
} from '@/lib/branchSettings';
import type { TaxLineSettings, TaxSettings } from '@/types/branchSettings';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { NumberField } from '../shared/NumberField';
import { SettingsEditor, usePrefixWords } from '../shared/SettingsEditor';
import { SettingsCard, SettingsNote, ToggleRow } from '../shared/SettingsParts';
import { SettingsFold, SettingsFolds } from '../shared/SettingsFold';
import styles from './TaxEditor.module.css';

/** The service charge a branch starts with when staff switch it on. */
const DEFAULT_SERVICE_BP = 500;

/** The problems with what invoices print. */
const ON_INVOICES = new Set<SettingsError>([
  'legalName',
  'invoicePrefix',
  'invoicePrefixTaken',
  'sacCode',
  'fssai',
]);

/** The example bill's item total, in major units. */
const EXAMPLE_ITEMS = 1000;

/** Basis points as a percentage to type (250 → 2.5), and back. */
const toPercent = (bp: number | null) => (bp === null || Number.isNaN(bp) ? undefined : bp / 100);
const toBp = (percent: number | undefined) =>
  percent === undefined ? Number.NaN : Math.round(percent * 100);

/**
 * Settings › Tax & service charge: whether the branch charges tax (GST in India, VAT in Nepal;
 * a branch not registered bills without it, as a "Bill of supply" or a "Bill") and the GSTIN or
 * PAN printed on bills; and a service charge or none. Folded away, as they're set once: the
 * business name and numbers on invoices, the rate of each of the region's taxes (and what it's
 * charged on), whether discounts come off before tax, and rounding the total. An example bill
 * shows the result. New bills use them; placed orders keep theirs.
 */
export function TaxEditor() {
  const t = useContent('common');
  const cart = useContent('cart');
  const service = useContent('service');
  const { branch, region } = useAdminWorkspace();
  // "GST" in India, "VAT" in Nepal: the region's first tax names the switch.
  const taxNameOf = (value: TaxSettings) => t(`adminSettings.tax.taxNames.${taxNameKey(value)}`);
  const prefixWords = usePrefixWords();

  return (
    <SettingsEditor
      section="tax"
      title={t('adminSettings.sections.tax.title')}
      subtitle={t('adminSettings.tax.subtitle')}
      check={(value, data) => [
        ...taxErrors(value, data.settings.tax, data.settings.details.country),
        // Its invoices mustn't start like another branch's (ADR-097).
        ...(prefixSharedWith(
          'tax',
          data.settings.details.orderPrefix,
          value.invoicePrefix,
          data.choices.takenPrefixes,
        )
          ? (['invoicePrefixTaken'] as const)
          : []),
      ]}
      messageVars={(value, data) => ({
        tax: taxNameOf(value),
        ...prefixWords('tax', data.settings.details.orderPrefix, value.invoicePrefix, data),
      })}
    >
      {({ value, set, saved, errors, data }) => {
        const taxName = taxNameOf(value);
        const wording = taxWording(region.country, value);
        const setLine = (index: number, next: Partial<TaxLineSettings>) =>
          set({
            ...value,
            lines: value.lines.map((l, i) => (i === index ? { ...l, ...next } : l)),
          });
        const lineName = (line: TaxLineSettings) =>
          cart(`priceSummary.lines.${line.labelKey}`, {
            rate: Number.isNaN(line.rateBp) ? '–' : formatRate(line.rateBp),
          });
        const serviceOn = value.serviceChargeBp !== null;

        return (
          <>
            <SettingsCard>
              <ToggleRow
                id="tax-enabled"
                label={t('adminSettings.tax.charge', { tax: taxName })}
                hint={
                  value.enabled
                    ? t('adminSettings.tax.chargeOn', { tax: taxName })
                    : t('adminSettings.tax.chargeOff', {
                        tax: taxName,
                        title: service(`region.taxInvoice.${wording.invoiceKey}`),
                      })
                }
                checked={value.enabled}
                onChange={(on) => set({ ...value, enabled: on })}
              />
              <Input
                id="tax-id"
                label={t(`adminSettings.tax.taxIds.${wording.taxIdKey}`)}
                hint={t(`adminSettings.tax.taxIdHints.${wording.taxIdKey}`)}
                value={value.taxId}
                // Charging tax needs it (audit H4); otherwise it's only printed on bills.
                optional={!value.enabled}
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                className={styles.taxId}
                error={
                  errors.includes('taxId')
                    ? t('adminSettings.errors.taxId')
                    : errors.includes('taxIdRequired')
                      ? t('adminSettings.errors.taxIdRequired', { tax: taxName })
                      : undefined
                }
                onChange={(event) => set({ ...value, taxId: event.target.value.toUpperCase() })}
              />
            </SettingsCard>

            <SettingsCard>
              <ToggleRow
                id="service-charge"
                label={t('adminSettings.tax.serviceOn')}
                hint={
                  serviceOn
                    ? t('adminSettings.tax.serviceOnHint')
                    : t('adminSettings.tax.serviceOffHint')
                }
                checked={serviceOn}
                onChange={(on) =>
                  set({
                    ...value,
                    serviceChargeBp: on ? (saved.serviceChargeBp ?? DEFAULT_SERVICE_BP) : null,
                  })
                }
              />
              {serviceOn && (
                <NumberField
                  id="service-rate"
                  label={t('adminSettings.tax.rate')}
                  value={toPercent(value.serviceChargeBp)}
                  error={
                    errors.includes('serviceRate')
                      ? t('adminSettings.errors.serviceRate')
                      : undefined
                  }
                  className={styles.narrow}
                  onChange={(percent) => set({ ...value, serviceChargeBp: toBp(percent) })}
                />
              )}
            </SettingsCard>

            <SettingsFolds>
              {/* What invoices print: the server's fields (a branch read from the mock has none). */}
              {value.legalName !== undefined && (
                <SettingsFold
                  id="invoices"
                  title={t('adminSettings.tax.invoice.title')}
                  value={t('adminSettings.tax.invoice.now', {
                    name: value.legalName.trim() || branch.name,
                    prefix:
                      (value.invoicePrefix?.trim() || data.settings.details.orderPrefix) ?? '',
                  })}
                  hint={t('adminSettings.tax.invoice.hint')}
                  hold={errors.some((e) => ON_INVOICES.has(e))}
                >
                  <Input
                    id="tax-legal-name"
                    label={t('adminSettings.tax.invoice.legalName')}
                    hint={t('adminSettings.tax.invoice.legalNameHint')}
                    value={value.legalName}
                    optional
                    maxLength={120}
                    error={
                      errors.includes('legalName') ? t('adminSettings.errors.legalName') : undefined
                    }
                    onChange={(event) => set({ ...value, legalName: event.target.value })}
                  />
                  <Input
                    id="tax-invoice-prefix"
                    label={t('adminSettings.tax.invoice.prefix')}
                    hint={t('adminSettings.tax.invoice.prefixHint')}
                    value={value.invoicePrefix ?? ''}
                    optional
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={5}
                    className={styles.taxId}
                    error={
                      errors.includes('invoicePrefix')
                        ? t('adminSettings.errors.invoicePrefix')
                        : errors.includes('invoicePrefixTaken')
                          ? t(
                              'adminSettings.errors.invoicePrefixTaken',
                              prefixWords(
                                'tax',
                                data.settings.details.orderPrefix,
                                value.invoicePrefix,
                                data,
                              ),
                            )
                          : undefined
                    }
                    onChange={(event) =>
                      set({ ...value, invoicePrefix: event.target.value.toUpperCase() })
                    }
                  />
                  {region.country === 'IN' && (
                    <>
                      <Input
                        id="tax-sac"
                        label={t('adminSettings.tax.invoice.sacCode')}
                        hint={t('adminSettings.tax.invoice.sacCodeHint')}
                        value={value.sacCode ?? ''}
                        optional
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={8}
                        className={styles.taxId}
                        error={
                          errors.includes('sacCode') ? t('adminSettings.errors.sacCode') : undefined
                        }
                        onChange={(event) => set({ ...value, sacCode: event.target.value })}
                      />
                      <Input
                        id="tax-fssai"
                        label={t('adminSettings.tax.invoice.fssai')}
                        hint={t('adminSettings.tax.invoice.fssaiHint')}
                        value={value.fssai ?? ''}
                        optional
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={14}
                        className={styles.taxId}
                        error={
                          errors.includes('fssai') ? t('adminSettings.errors.fssai') : undefined
                        }
                        onChange={(event) => set({ ...value, fssai: event.target.value })}
                      />
                    </>
                  )}
                </SettingsFold>
              )}
              {value.enabled && (
                <SettingsFold
                  id="tax-rates"
                  title={t('adminSettings.tax.taxes', { tax: taxName })}
                  value={value.lines.map(lineName).join(', ')}
                  hint={t('adminSettings.tax.taxesHint')}
                  hold={errors.includes('taxRate')}
                >
                  <ul className={styles.lines}>
                    {value.lines.map((line, i) => {
                      const bad =
                        !Number.isInteger(line.rateBp) || line.rateBp < 0 || line.rateBp > 5000;
                      const parts =
                        line.parts && !bad
                          ? splitRate(line.rateBp, line.parts.length)
                              .map((rate, j) =>
                                cart(`priceSummary.lines.${line.parts![j]!.labelKey}`, {
                                  rate: formatRate(rate),
                                }),
                              )
                              .join(' + ')
                          : undefined;
                      return (
                        <li key={line.id} className={styles.line}>
                          <p className={styles.lineName}>{lineName(line)}</p>
                          <NumberField
                            id={`tax-${line.id}`}
                            label={t('adminSettings.tax.rate')}
                            value={toPercent(line.rateBp)}
                            error={bad ? t('adminSettings.errors.taxRate') : undefined}
                            hint={parts && t('adminSettings.tax.parts', { parts })}
                            onChange={(percent) => setLine(i, { rateBp: toBp(percent) })}
                          />
                          {serviceOn && (
                            <Select
                              id={`tax-${line.id}-base`}
                              label={t('adminSettings.tax.base')}
                              value={line.base}
                              onChange={(event) =>
                                setLine(i, { base: event.target.value as TaxLineSettings['base'] })
                              }
                            >
                              <option value="items">{t('adminSettings.tax.baseItems')}</option>
                              <option value="itemsPlusService">
                                {t('adminSettings.tax.baseItemsPlusService')}
                              </option>
                            </Select>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </SettingsFold>
              )}
              <SettingsFold
                id="bill-rules"
                title={t('adminSettings.tax.bill')}
                value={[
                  t(
                    value.discountBeforeTax
                      ? 'adminSettings.tax.billNow.beforeTax'
                      : 'adminSettings.tax.billNow.afterTax',
                  ),
                  t(
                    value.roundTotal
                      ? 'adminSettings.tax.billNow.rounded'
                      : 'adminSettings.tax.billNow.exact',
                  ),
                ].join(' · ')}
              >
                <ToggleRow
                  id="discount-before-tax"
                  label={t('adminSettings.tax.discountBeforeTax')}
                  hint={
                    value.discountBeforeTax
                      ? t('adminSettings.tax.discountBeforeTaxOn')
                      : t('adminSettings.tax.discountBeforeTaxOff')
                  }
                  checked={value.discountBeforeTax}
                  onChange={(on) => set({ ...value, discountBeforeTax: on })}
                />
                <ToggleRow
                  id="round-total"
                  label={t('adminSettings.tax.roundTotal', { symbol: region.currency.symbol })}
                  hint={
                    value.roundTotal
                      ? t('adminSettings.tax.roundTotalOn')
                      : t('adminSettings.tax.roundTotalOff')
                  }
                  checked={value.roundTotal}
                  onChange={(on) => set({ ...value, roundTotal: on })}
                />
              </SettingsFold>
            </SettingsFolds>

            {errors.length === 0 && <ExampleBill value={value} />}
            <SettingsNote>{t('adminSettings.tax.note')}</SettingsNote>
          </>
        );
      }}
    </SettingsEditor>
  );
}

/** A bill for an example item total under the draft's rules, line by line. */
function ExampleBill({ value }: { value: TaxSettings }) {
  const t = useContent('common');
  const cart = useContent('cart');
  const { region, money } = useAdminWorkspace();
  const rules = withTax(region, value);
  const bill = calculateBill([{ unitPrice: EXAMPLE_ITEMS, quantity: 1 }], rules);
  const rows: [string, string][] = [
    [cart('priceSummary.itemTotal'), money.formatMinor(bill.itemTotalMinor)],
    ...bill.lines.flatMap((line) =>
      (line.parts ?? [line]).map((l): [string, string] => [
        cart(`priceSummary.lines.${l.labelKey}`, l.vars),
        money.formatMinor(l.amountMinor),
      ]),
    ),
    ...(bill.showRoundOff
      ? [
          [cart('priceSummary.roundOff'), money.formatSignedMinor(bill.roundOffMinor)] as [
            string,
            string,
          ],
        ]
      : []),
  ];
  return (
    <SettingsCard
      title={t('adminSettings.tax.example')}
      hint={t('adminSettings.tax.exampleHint', { amount: money.format(EXAMPLE_ITEMS) })}
    >
      <dl className={styles.bill}>
        {rows.map(([label, amount]) => (
          <div key={label} className={styles.row}>
            <dt>{label}</dt>
            <dd>{amount}</dd>
          </div>
        ))}
        <div className={styles.total}>
          <dt>{cart('priceSummary.toPay')}</dt>
          <dd>{money.formatMinor(bill.totalMinor)}</dd>
        </div>
      </dl>
    </SettingsCard>
  );
}
