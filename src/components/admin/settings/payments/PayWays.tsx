'use client';

import Link from 'next/link';
import type { BranchSettingsResponse } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { planModes } from '@/lib/adminPlan';
import { settingsHref } from '@/lib/adminSettings';
import {
  isPaymentChannel,
  payScreens,
  payWays,
  withPayWay,
  type PayScreen,
  type PayWay,
  type PayWayId,
} from '@/lib/branchSettings';
import { cx } from '@/lib/cx';
import { numberLocale } from '@/lib/money';
import { qrFor } from '@/lib/payments';
import type { PaymentSettings } from '@/types/branchSettings';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsNote, ToggleRow } from '../shared/SettingsEditor';
import styles from './PaymentMethodsEditor.module.css';

const DINE_IN = payScreens(['dineIn']);

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/**
 * The ways to pay, a switch each for every screen guests pay on. A row says where its way is on
 * ("Everywhere", "Not on delivery"), counting only the ways to order switched on, and whether it
 * has the QR code staff show; before saving, also what a switch will change that isn't plain to
 * see. A screen left without a way to pay is named below them.
 */
export function PayWays({
  value,
  saved,
  data,
  onChange,
}: {
  value: PaymentSettings;
  saved: PaymentSettings;
  data: BranchSettingsResponse;
  onChange: (next: PaymentSettings) => void;
}) {
  const t = useContent('common');
  const checkout = useContent('checkout');
  const { branch, region } = useAdminWorkspace();
  const choices = data.choices.payments;
  const modes = planModes(branch);
  const screens = payScreens(modes);
  const inUse = payScreens(modes.filter((m) => data.settings.services[m]));
  const before = payWays(saved, choices, inUse);
  const now = payWays(value, choices, inUse);

  const nameOf = (id: PayWayId) =>
    id === 'online' || id === 'card'
      ? checkout(`payment.methods.${id}.title`)
      : t(`paymentMethods.${id}`);
  const list = (type: 'conjunction' | 'disjunction', names: string[]) =>
    new Intl.ListFormat(numberLocale(region), { type }).format(names);
  /** "dine-in checkout", "delivery"; all three of dine-in's are "dine-in". */
  const names = (of: readonly PayScreen[]) => {
    const dineIn = DINE_IN.every((s) => of.includes(s));
    return [
      ...(dineIn ? [t('adminSettings.payments.ways.screens.dineIn')] : []),
      ...of
        .filter((s) => !(dineIn && DINE_IN.includes(s)))
        .map((s) => t(`adminSettings.payments.ways.screens.${s}`)),
    ];
  };

  const where = ({ id, screens: possible, on }: PayWay) => {
    if (on.length === 0) return t('adminSettings.payments.ways.off');
    // In person: where it's paid.
    if (id === 'cash') {
      const places = on.flatMap((s) =>
        s === 'bill' ? [] : [t(`adminSettings.payments.ways.places.${s}`)],
      );
      return sentence(list('conjunction', places));
    }
    const missing = possible.filter((s) => !on.includes(s));
    if (missing.length > on.length) {
      return t('adminSettings.payments.ways.onlyOn', { screens: list('conjunction', names(on)) });
    }
    if (missing.length > 0) {
      return t('adminSettings.payments.ways.notOn', {
        screens: list('disjunction', names(missing)),
      });
    }
    // Some countries' methods aren't for every screen: then the ones they're for.
    return inUse.every((s) => on.includes(s))
      ? t('adminSettings.payments.ways.everywhere')
      : sentence(list('conjunction', names(on)));
  };

  /** Its QR code, for a way paid by scanning at the table. */
  const qrOf = ({ id, on }: PayWay) => {
    if (id === 'online' || !choices.qr.includes(id) || !on.includes('atTable')) return null;
    const qr = qrFor(id, data.settings.paymentQrs);
    if (qr) return t(`adminSettings.payments.ways.${qr.method === id ? 'qrAdded' : 'qrFonepay'}`);
    // One just switched on is on the QR codes page once it's saved.
    if (!saved.atTable.includes(id)) return null;
    return (
      <Link
        href={settingsHref('paymentQrs')}
        className={styles.addQr}
        aria-label={t('adminSettings.payments.ways.addQrFor', { method: nameOf(id) })}
      >
        {t('adminSettings.payments.ways.addQr')}
      </Link>
    );
  };

  /** What saving changes that the row alone wouldn't tell. */
  const noteOn = (id: PayWayId) => {
    const was = before.find((w) => w.id === id);
    const is = now.find((w) => w.id === id);
    if (!was || !is || was.on.length === 0) return null;
    if (id === 'cash' && is.on.length === 0) return t('adminSettings.payments.ways.noCash');
    return was.on.length < was.screens.length && is.on.length === is.screens.length
      ? t('adminSettings.payments.ways.nowEverywhere', {
          method: nameOf(id),
          part: t('adminSettings.payments.byScreen'),
        })
      : null;
  };

  const without = screens.filter(
    (s) => (isPaymentChannel(s) ? value[s].methods : value.atTable).length === 0,
  );

  return (
    <div className={styles.panel}>
      <ul>
        {payWays(value, choices, screens).map((way) => {
          const here = now.find((w) => w.id === way.id);
          // On only where nothing is ordered now (delivery switched off): it says so.
          const line = where(here?.on.length ? here : way);
          const qr = qrOf(way);
          const note = noteOn(way.id);
          return (
            <li key={way.id} className={styles.way}>
              <ToggleRow
                plain
                id={`pay-${way.id}`}
                label={nameOf(way.id)}
                hint={
                  qr ? (
                    <>
                      {line} · {qr}
                    </>
                  ) : (
                    line
                  )
                }
                checked={way.on.length > 0}
                onChange={(on) => onChange(withPayWay(value, way.id, on, choices, screens, saved))}
              />
              {note && <SettingsNote>{note}</SettingsNote>}
            </li>
          );
        })}
      </ul>
      {without.length > 0 && (
        <p className={cx(styles.way, styles.error)} role="alert">
          {without.length === 1 && without[0] === 'bill'
            ? t('adminSettings.payments.ways.noneOnBill')
            : t('adminSettings.payments.ways.none', {
                screens: list('conjunction', names(without)),
              })}
        </p>
      )}
    </div>
  );
}
