'use client';

import { useMemo } from 'react';
import { useBranches, useContent } from '@/api/hooks';
import { Input, Select, Textarea } from '@/components/ui';
import {
  COUNTRY_CODES,
  COUNTRY_DEFAULTS,
  CURRENCIES,
  CURRENCY_CODES,
  LOCALES,
  LOCALE_CODES,
  isMasterValue,
  isTimeZone,
  timeZonesWith,
} from '@/config/masters';
import { useNow } from '@/hooks/useNow';
import {
  LIMITS,
  detailsErrors,
  dialCodeOf,
  orderCodeOf,
  prefixSharedWith,
  type SettingsError,
} from '@/lib/branchSettings';
import { createClock } from '@/lib/clock';
import { createMoney } from '@/lib/money';
import type { BranchSettingsResponse } from '@/api/contracts';
import type { BranchDetails } from '@/types/branchSettings';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsEditor, usePrefixWords } from '../shared/SettingsEditor';
import { FieldGrid, SettingsCard, SettingsNote } from '../shared/SettingsParts';
import { SettingsFold, SettingsFolds } from '../shared/SettingsFold';
import { BranchPhotoField } from './BranchPhotoField';

/** The details typed into a text field. */
type TextField = 'name' | 'shortName' | 'city' | 'address' | 'phone';

/** Which field each problem belongs to, to show it there. */
const FIELD_OF: Partial<Record<SettingsError, keyof BranchDetails>> = {
  nameRequired: 'name',
  nameLong: 'name',
  shortNameRequired: 'shortName',
  shortNameLong: 'shortName',
  shortNameTaken: 'shortName',
  cityRequired: 'city',
  cityLong: 'city',
  addressRequired: 'address',
  addressLong: 'address',
  phoneInvalid: 'phone',
  phoneRegion: 'phone',
  wifiLong: 'wifiName',
  taglineLong: 'tagline',
  orderPrefix: 'orderPrefix',
  orderPrefixTaken: 'orderPrefix',
  orderStart: 'orderStart',
  image: 'image',
  country: 'country',
  timezone: 'timezone',
  locale: 'locale',
  currency: 'currency',
};

/**
 * Settings › Branch details: the branch's name, the short name staff and guests tell it apart
 * by, its city, address, phone and photo. Folded away, as they're set once: the restaurant's
 * tagline (shared by its branches), how its orders are numbered (prefix and starting number,
 * "BLR-001"), and its region — country, time zone, locale and currency. Another country brings
 * its phone rules, taxes and payment methods on saving.
 */
export function BranchDetailsEditor() {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const others = useBranches()
    .filter((b) => b.id !== branch.id)
    .map((b) => b.shortName);
  const prefixWords = usePrefixWords();
  /** Its order prefix and invoices as saved, against the other branches' (ADR-097). */
  const prefixVars = (value: BranchDetails, data: BranchSettingsResponse) =>
    prefixWords('details', value.orderPrefix, data.settings.tax.invoicePrefix, data);

  return (
    <SettingsEditor
      section="details"
      title={t('adminSettings.sections.details.title')}
      subtitle={t('adminSettings.details.subtitle')}
      check={(value, data) => [
        ...detailsErrors(value, others),
        ...(prefixSharedWith(
          'details',
          value.orderPrefix,
          data.settings.tax.invoicePrefix,
          data.choices.takenPrefixes,
        )
          ? (['orderPrefixTaken'] as const)
          : []),
      ]}
      messageVars={(value, data) => ({
        dialCode: dialCodeOf(value.country),
        ...prefixVars(value, data),
      })}
    >
      {({ value, saved, set, errors, data }) => {
        const dialCode = dialCodeOf(value.country);
        const vars = { dialCode, ...prefixVars(value, data) };
        const errorFor = (field: keyof BranchDetails) => {
          const code = errors.find((e) => FIELD_OF[e] === field);
          return code ? t(`adminSettings.errors.${code}`, vars) : undefined;
        };
        const field = (key: TextField) => ({
          id: `branch-${key}`,
          value: value[key],
          error: errorFor(key),
          onChange: (event: { target: { value: string } }) =>
            set({ ...value, [key]: event.target.value }),
        });
        return (
          <>
            <SettingsCard>
              <FieldGrid>
                <Input
                  {...field('name')}
                  label={t('adminSettings.details.name')}
                  maxLength={LIMITS.name + 10}
                  autoComplete="organization"
                />
                <Input
                  {...field('shortName')}
                  label={t('adminSettings.details.shortName')}
                  hint={t('adminSettings.details.shortNameHint')}
                  maxLength={LIMITS.shortName + 10}
                  autoComplete="off"
                />
                <Input
                  {...field('city')}
                  label={t('adminSettings.details.city')}
                  maxLength={LIMITS.city + 10}
                  autoComplete="address-level2"
                />
                <Input
                  {...field('phone')}
                  label={t('adminSettings.details.phone')}
                  hint={t('adminSettings.details.phoneHint', { dialCode })}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </FieldGrid>
              <Textarea
                {...field('address')}
                label={t('adminSettings.details.address')}
                hint={t('adminSettings.details.addressHint')}
                rows={2}
                maxLength={LIMITS.address + 20}
                autoComplete="street-address"
              />
            </SettingsCard>

            <SettingsCard
              id="branch-photo"
              title={t('adminSettings.details.photo')}
              hint={t('adminSettings.details.photoHint')}
            >
              <BranchPhotoField
                image={value.image ?? null}
                name={value.shortName || value.name}
                error={errorFor('image')}
                onChange={(image) => set({ ...value, image })}
              />
            </SettingsCard>

            <SettingsFolds>
              <SettingsFold
                id="tagline"
                title={t('adminSettings.details.tagline')}
                value={value.tagline?.trim() || t('adminSettings.details.taglineNone')}
                hold={errorFor('tagline') !== undefined}
              >
                <Input
                  id="branch-tagline"
                  value={value.tagline ?? ''}
                  error={errorFor('tagline')}
                  onChange={(event) => set({ ...value, tagline: event.target.value })}
                  label={t('adminSettings.details.tagline')}
                  hint={t('adminSettings.details.taglineHint')}
                  optional
                  maxLength={LIMITS.tagline + 10}
                  autoComplete="off"
                />
              </SettingsFold>
              {value.orderPrefix !== undefined && value.orderStart !== undefined && (
                <SettingsFold
                  id="order-numbers"
                  title={t('adminSettings.details.orders')}
                  value={t('adminSettings.details.ordersNow', {
                    example: orderCodeOf(value.orderPrefix, value.orderStart || 1),
                  })}
                  hint={t('adminSettings.details.ordersHint')}
                  hold={
                    errorFor('orderPrefix') !== undefined || errorFor('orderStart') !== undefined
                  }
                >
                  <FieldGrid>
                    <Input
                      id="branch-orderPrefix"
                      label={t('adminSettings.details.orderPrefix')}
                      hint={t('adminSettings.details.orderPrefixHint')}
                      value={value.orderPrefix}
                      error={errorFor('orderPrefix')}
                      maxLength={5}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) =>
                        set({
                          ...value,
                          orderPrefix: event.target.value.toUpperCase().replace(/[^A-Z]/g, ''),
                        })
                      }
                    />
                    <Input
                      id="branch-orderStart"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={LIMITS.orderStart}
                      step={1}
                      label={t('adminSettings.details.orderStart')}
                      hint={t('adminSettings.details.orderStartHint')}
                      value={Number.isNaN(value.orderStart) ? '' : value.orderStart}
                      error={errorFor('orderStart')}
                      onChange={(event) =>
                        set({ ...value, orderStart: event.target.valueAsNumber })
                      }
                    />
                  </FieldGrid>
                  {value.orderPrefix && (
                    <p className="t-small c2">
                      {t('adminSettings.details.orderExample', {
                        example: orderCodeOf(value.orderPrefix, value.orderStart || 1),
                      })}
                    </p>
                  )}
                </SettingsFold>
              )}
              <RegionFold value={value} saved={saved} set={set} errorFor={errorFor} />
            </SettingsFolds>
          </>
        );
      }}
    </SettingsEditor>
  );
}

/** Where the branch is: country, time zone, locale and currency, with what changing them does. */
function RegionFold({
  value,
  saved,
  set,
  errorFor,
}: {
  value: BranchDetails;
  saved: BranchDetails;
  set: (next: BranchDetails) => void;
  errorFor: (field: keyof BranchDetails) => string | undefined;
}) {
  const t = useContent('common');
  const now = useNow(60_000);
  const zones = useMemo(
    () => timeZonesWith([COUNTRY_DEFAULTS[value.country].timezone]),
    [value.country],
  );
  const locale = isMasterValue('locales', value.locale) ? value.locale : null;
  const currency = isMasterValue('currencies', value.currency) ? value.currency : null;
  const localTime =
    now && locale && isTimeZone(value.timezone)
      ? createClock({ locale, timezone: value.timezone }).time(now)
      : '';
  // Nepal has its own calendar: the branch picks the one its dates are shown in.
  const calendars = COUNTRY_DEFAULTS[value.country].calendar === 'bs';
  const calendar = value.calendar ?? 'ad';
  const today =
    now && locale && isTimeZone(value.timezone)
      ? createClock({ locale, timezone: value.timezone, calendar }).date(now)
      : '';
  const fallback: string | undefined = locale
    ? (LOCALES[locale] as { fallback?: string }).fallback
    : undefined;
  const example =
    locale && currency
      ? createMoney({
          locale,
          localeFallback: fallback,
          currency: { code: currency, ...CURRENCIES[currency] },
        }).format(1234.5)
      : '';

  const wrong = (['country', 'timezone', 'locale', 'currency'] as const).some(
    (f) => errorFor(f) !== undefined,
  );
  // Another country or currency changes more than this page: its warning stays in view.
  const moved = value.country !== saved.country || value.currency !== saved.currency;

  return (
    <SettingsFold
      id="region"
      title={t('adminSettings.details.region')}
      value={[
        t(`countryNames.${value.country}`),
        value.currency,
        ...(calendars ? [t(`adminSettings.details.calendars.${calendar}`)] : []),
      ].join(' · ')}
      hint={t('adminSettings.details.regionHint')}
      hold={wrong || moved}
    >
      <FieldGrid>
        <Select
          id="branch-country"
          label={t('adminSettings.details.country')}
          value={value.country}
          error={errorFor('country')}
          onChange={(event) => {
            const country = event.target.value as BranchDetails['country'];
            // A new country starts with its usual time zone, locale and currency.
            set({ ...value, country, ...COUNTRY_DEFAULTS[country] });
          }}
        >
          {COUNTRY_CODES.map((code) => (
            <option key={code} value={code}>
              {t(`countryNames.${code}`)}
            </option>
          ))}
        </Select>
        {/*
          A field to type in with suggestions, not a select: hundreds of zones in a native
          dropdown open over the field in Chrome, and letting go of the mouse picks whatever
          zone is under it.
        */}
        <Input
          id="branch-timezone"
          label={t('adminSettings.details.timezone')}
          hint={
            localTime
              ? t('adminSettings.details.timezoneHint', { time: localTime })
              : t('adminSettings.details.timezoneSearch')
          }
          list="branch-timezones"
          autoComplete="off"
          spellCheck={false}
          placeholder={COUNTRY_DEFAULTS[value.country].timezone}
          value={value.timezone}
          error={errorFor('timezone')}
          onChange={(event) => set({ ...value, timezone: event.target.value.trim() })}
        />
        <datalist id="branch-timezones">
          {zones.map((zone) => (
            <option key={zone} value={zone} />
          ))}
        </datalist>
        <Select
          id="branch-locale"
          label={t('adminSettings.details.locale')}
          hint={example && t('adminSettings.details.localeHint', { example })}
          value={value.locale}
          error={errorFor('locale')}
          onChange={(event) => set({ ...value, locale: event.target.value })}
        >
          {LOCALE_CODES.map((code) => (
            <option key={code} value={code}>
              {t(`masters.locales.${code}`)}
            </option>
          ))}
        </Select>
        <Select
          id="branch-currency"
          label={t('adminSettings.details.currency')}
          value={value.currency}
          error={errorFor('currency')}
          onChange={(event) => set({ ...value, currency: event.target.value })}
        >
          {CURRENCY_CODES.map((code) => (
            <option key={code} value={code}>
              {t('adminSettings.details.currencyOption', {
                code,
                name: t(`masters.currencies.${code}`),
                symbol: CURRENCIES[code].symbol,
              })}
            </option>
          ))}
        </Select>
        {calendars && (
          <Select
            id="branch-calendar"
            label={t('adminSettings.details.calendar')}
            hint={today && t('adminSettings.details.calendarHint', { today })}
            value={calendar}
            onChange={(event) =>
              set({ ...value, calendar: event.target.value === 'bs' ? 'bs' : 'ad' })
            }
          >
            <option value="bs">{t('adminSettings.details.calendars.bs')}</option>
            <option value="ad">{t('adminSettings.details.calendars.ad')}</option>
          </Select>
        )}
      </FieldGrid>
      {value.country !== saved.country && (
        <SettingsNote tone="warn">
          {t('adminSettings.details.countryChanged', {
            country: t(`countryNames.${value.country}`),
          })}
        </SettingsNote>
      )}
      {value.currency !== saved.currency && (
        <SettingsNote tone="warn">{t('adminSettings.details.currencyChanged')}</SettingsNote>
      )}
    </SettingsFold>
  );
}
