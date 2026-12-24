'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useContent, useExpenseCategories, useExpenses } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useDeviceJSON } from '@/hooks/useDeviceJSON';
import type { DayRange } from '@/lib/dayRange';
import { isObject } from '@/lib/isObject';
import { numberLocale, sumMoney } from '@/lib/money';
import { monthWord, repeatOffers, type RepeatOffer } from '@/lib/repeatExpenses';
import { STORAGE_KEYS } from '@/lib/storage';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useExpenseText } from './useExpenseText';
import forms from './Expenses.module.css';
import styles from './Repeat.module.css';

const RepeatDialog = dynamic(() => import('./RepeatDialog').then((m) => m.RepeatDialog), {
  ssr: false,
});

/** Per branch, on this device: the months it's hidden for (their first days). */
type Hidden = Record<string, string[]>;
const isHidden = (v: unknown): v is Hidden => isObject(v) && Object.values(v).every(Array.isArray);
const NOTHING_HIDDEN: Hidden = {};
const MONTHS_KEPT = 12;

/** Both months' expenses in one read; with more than these, nothing is offered. */
const LIMIT = 2000;
/** How many categories the card names. */
const NAMED = 3;

/**
 * "Paid in Kartik, not yet in Mangsir: Salaries, Rent…": the costs of the month before that the
 * month shown (`days`) doesn't have, one tap from being added (RepeatDialog). There only when
 * something that comes once a month is missing, until it's hidden for that month on this device.
 */
export function RepeatCard({
  days,
  before,
  today,
}: {
  days: DayRange;
  before: DayRange;
  today: string;
}) {
  const t = useContent('common');
  const { branch, region, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const { showToast } = useToast();
  const [kept, setKept] = useDeviceJSON(STORAGE_KEYS.expenseRepeats, isHidden, NOTHING_HIDDEN);
  const hiddenFor = kept[branch.id] ?? [];
  const hidden = hiddenFor.includes(days.from);
  // What the dialog was opened with: it stays while its rows are saved and leave the offer.
  const [open, setOpen] = useState<RepeatOffer[] | null>(null);
  const both = { from: before.from, to: days.to, limit: LIMIT };
  const read = useExpenses(branch.id, both, !hidden).data?.pages[0];
  const categories = useExpenseCategories(branch.id).data?.categories;

  // Part of the list (`next`) could offer what is already there.
  const offers =
    read && categories && !read.next && !hidden
      ? repeatOffers(
          read.expenses.filter((e) => e.day < days.from),
          read.expenses.filter((e) => e.day >= days.from),
          new Set(categories.filter((c) => c.hidden).map((c) => c.id)),
        )
      : [];
  const monthly = offers.filter((o) => !o.often);
  const month = monthWord(days.from, clock.calendar);
  const names = [...new Set(monthly.map((o) => o.was.category.name))];
  const more = names.length - NAMED;
  const list = new Intl.ListFormat(numberLocale(region), { type: 'conjunction' }).format([
    ...names.slice(0, NAMED),
    ...(more > 0 ? [t.plural('adminExpenses.repeat.more', more)] : []),
  ]);

  const hide = () => {
    setKept({ ...kept, [branch.id]: [...hiddenFor, days.from].slice(-MONTHS_KEPT) });
    showToast(t('adminExpenses.repeat.hidden', { month }), {
      actionLabel: t('adminExpenses.repeat.undo'),
      onAction: () => setKept(kept),
    });
  };

  return (
    <>
      {monthly.length > 0 && (
        <section className={styles.card} aria-labelledby="repeat-title">
          <span className={styles.icon} aria-hidden="true">
            <Icon name="calendar" size="sm" />
          </span>
          <div className={styles.cardText}>
            <h2 id="repeat-title" className={styles.cardTitle}>
              {t('adminExpenses.repeat.title', {
                before: monthWord(before.from, clock.calendar),
                month,
              })}
            </h2>
            <p className={forms.hint}>
              {t('adminExpenses.repeat.names', {
                names: list,
                amount: text.amount(sumMoney(monthly.map((o) => o.was.amount))),
              })}
            </p>
          </div>
          <div className={styles.cardActions}>
            <Button size="sm" iconStart="plus" onClick={() => setOpen(offers)}>
              {t('adminExpenses.repeat.open')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={t('adminExpenses.repeat.hideLabel', { month })}
              onClick={hide}
            >
              {t('adminExpenses.repeat.hide')}
            </Button>
          </div>
        </section>
      )}
      {open && (
        <RepeatDialog
          offers={open}
          days={days}
          before={before}
          today={today}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
