'use client';

import { useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useSetReservationRules } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { ReservationRules } from '@/types/admin';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ReservationExtras.module.css';

/** A whole number typed in a box: none while it isn't one. */
const wholeNumber = (text: string, max: number): number | null =>
  /^\d{1,3}$/.test(text) && Number(text) <= max ? Number(text) : null;

/** The most each whole-number rule takes. */
const MAX = {
  noShowAfterMinutes: 240,
  depositPartySize: 50,
  depositAfterNoShows: 20,
  depositCancelHours: 168,
} as const;

/**
 * The branch's booking rules: when a late party becomes a no-show, and when a deposit is asked
 * (party size, past no-shows), how much a head, and how long before the booking a cancellation
 * is still refunded.
 */
export function BookingRulesDialog({
  rules,
  onClose,
}: {
  rules: ReservationRules;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useSetReservationRules();
  const [form, setForm] = useState({
    noShowAfterMinutes: String(rules.noShowAfterMinutes),
    depositPartySize: String(rules.depositPartySize),
    depositAfterNoShows: String(rules.depositAfterNoShows),
    depositPerPerson: String(rules.depositPerPerson),
    depositCancelHours: String(rules.depositCancelHours),
  });
  const next = {
    noShowAfterMinutes: wholeNumber(form.noShowAfterMinutes, MAX.noShowAfterMinutes),
    depositPartySize: wholeNumber(form.depositPartySize, MAX.depositPartySize),
    depositAfterNoShows: wholeNumber(form.depositAfterNoShows, MAX.depositAfterNoShows),
    depositPerPerson: form.depositPerPerson === '' ? 0 : parseAmount(form.depositPerPerson),
    depositCancelHours: wholeNumber(form.depositCancelHours, MAX.depositCancelHours),
  };
  const valid = Object.values(next).every((v) => v !== null);
  // Save was tapped: a box out of range says so under it.
  const [tried, setTried] = useState(false);
  const field = (key: keyof typeof MAX, label: string, hint?: string) => (
    <AmountInput
      id={`rules-${key}`}
      label={label}
      symbol=""
      value={form[key]}
      error={
        tried && next[key] === null
          ? t('adminReservations.rules.rangeError', { max: MAX[key] })
          : undefined
      }
      onChange={(value) => setForm({ ...form, [key]: value })}
      hint={hint}
      compact
    />
  );

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminReservations.rules.title')}
      footer={
        <Button
          block
          iconStart="check"
          loading={save.isPending}
          onClick={() => {
            setTried(true);
            if (!valid) return;
            save.mutate(
              { branchId: branch.id, rules: next as ReservationRules },
              {
                onSuccess: () => {
                  showToast(t('adminReservations.rules.saved'), { tone: 'success' });
                  onClose();
                },
                onError: (error) =>
                  showToast(failedMessage(t, error, t('adminReservations.rules.failed')), {
                    tone: 'error',
                  }),
              },
            );
          }}
        >
          {t('adminReservations.rules.save')}
        </Button>
      }
    >
      <div className={styles.form}>
        <section className={styles.block} aria-labelledby="rules-no-show">
          <h3 id="rules-no-show" className={styles.label}>
            {t('adminReservations.rules.noShowTitle')}
          </h3>
          {field(
            'noShowAfterMinutes',
            t('adminReservations.rules.noShowAfter'),
            t('adminReservations.rules.noShowHint'),
          )}
        </section>
        <section className={styles.block} aria-labelledby="rules-deposit">
          <h3 id="rules-deposit" className={styles.label}>
            {t('adminReservations.rules.depositTitle')}
          </h3>
          {field(
            'depositPartySize',
            t('adminReservations.rules.partySize'),
            t('adminReservations.rules.partySizeHint'),
          )}
          {field(
            'depositAfterNoShows',
            t('adminReservations.rules.afterNoShows'),
            t('adminReservations.rules.afterNoShowsHint'),
          )}
          <AmountInput
            id="rules-depositPerPerson"
            label={t('adminReservations.rules.perPerson')}
            symbol={region.currency.symbol}
            value={form.depositPerPerson}
            onChange={(value) => setForm({ ...form, depositPerPerson: value })}
            compact
          />
          {field(
            'depositCancelHours',
            t('adminReservations.rules.cancelHours'),
            t('adminReservations.rules.cancelHoursHint'),
          )}
        </section>
      </div>
    </Dialog>
  );
}
