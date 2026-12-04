'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useCashDay, useContent } from '@/api/hooks';
import { useSignOffCashDay } from '@/api/mutations';
import { Button, Icon, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { differenceKind } from '@/lib/cashRegister';
import { cx } from '@/lib/cx';
import { SumRows } from '../payments/PaymentFields';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { SessionRow } from './SessionRow';
import { useWaysLabel } from './useWaysLabel';
import styles from './CashRegister.module.css';

/**
 * One day at the drawer (the branch's calendar day), in two places:
 * - Today › "Today so far" (no `onBack`): shown once a drawer has closed today, everything
 *   folded but the result and Sign off.
 * - History › a day (`onBack`): the full day, with "All days" to go back.
 * Both show where it stands (signed off, waiting, a drawer still open), did the cash match for
 * the drawers closed that day (a drawer still open isn't counted yet, and it's said so), the cash
 * during the day, card and UPI, the drawers, and Sign off the day (a manager, once every drawer
 * is closed).
 */
export function CashDayEnd({
  day,
  onOpenSession,
  onBack,
}: {
  day: string;
  onOpenSession: (id: string) => void;
  /** History: back to the list of days. Without it, this is Today so far. */
  onBack?: () => void;
}) {
  const t = useContent('common');
  const { branch, money, clock, can } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const waysLabel = useWaysLabel();
  const { showToast } = useToast();
  const [note, setNote] = useState('');
  const query = useCashDay(branch.id, day);
  const signOff = useSignOffCashDay();
  const summary = query.data;
  const dayLabel = clock.day(day);
  const isToday = !onBack;
  // Did the cash match: the drawers closed that day only (one still open isn't counted yet).
  const closed = summary?.sessions.filter((s) => s.closedAt !== undefined) ?? [];
  const openCount = (summary?.sessions.length ?? 0) - closed.length;
  const result = closed.reduce(
    (sum, s) => {
      const counted = s.counted ?? 0;
      const difference = s.difference ?? 0;
      return {
        expected: sum.expected + (s.expected ?? counted - difference),
        counted: sum.counted + counted,
        difference: sum.difference + difference,
      };
    },
    { expected: 0, counted: 0, difference: 0 },
  );

  // Today: nothing to show until a drawer has closed (the drawer above says the rest).
  if (isToday && closed.length === 0) return null;

  const sign = () =>
    signOff.mutate(
      { branchId: branch.id, day, ...(note.trim() ? { note: note.trim() } : {}) },
      {
        onSuccess: () => {
          setNote('');
          showToast(t('adminCash.day.signedToast', { day: dayLabel }), { tone: 'success' });
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'day_open')
              ? t('adminCash.day.status.open')
              : failedMessage(t, error, t('adminCash.day.signFailed')),
            { tone: 'error' },
          ),
      },
    );

  const head = onBack ? (
    <div className={styles.block}>
      <button type="button" className={styles.linkButton} onClick={onBack}>
        <Icon name="back" size="xs" />
        {t('adminCash.day.allDays')}
      </button>
      <h2 className={styles.cardTitle}>{dayLabel}</h2>
    </div>
  ) : null;

  if (!summary) {
    return (
      <div className={styles.form}>
        {head}
        <p className={styles.muted} aria-busy={!query.isError}>
          {query.isError ? t('adminCash.failed') : t('adminCash.loading')}
        </p>
      </div>
    );
  }
  if (summary.sessions.length === 0) {
    return (
      <div className={styles.form}>
        {head}
        <p className={styles.card}>{t('adminCash.day.status.empty')}</p>
      </div>
    );
  }

  const drawers = (
    <ul className={styles.history}>
      {summary.sessions.map((s) => (
        <li key={s.id}>
          <SessionRow session={s} onOpen={() => onOpenSession(s.id)} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className={styles.form}>
      {head}
      <section
        className={cx(
          styles.card,
          summary.signOff ? styles.daySigned : summary.open ? undefined : styles.dayWaiting,
        )}
        aria-labelledby={`day-status-${day}`}
      >
        {isToday && <h2 className={styles.cardTitle}>{t('adminCash.day.todayTitle')}</h2>}
        <div className={styles.dayHead}>
          <p
            id={`day-status-${day}`}
            className={cx(
              styles.dayHeadTitle,
              summary.signOff
                ? styles.signedText
                : summary.open
                  ? styles.openText
                  : styles.waitText,
            )}
          >
            <Icon name={summary.signOff ? 'checkc' : summary.open ? 'clock' : 'alert'} size="sm" />
            {summary.signOff
              ? summary.signOff.by
                ? t('adminCash.day.status.signed', {
                    name: summary.signOff.by,
                    time: clock.dateTime(summary.signOff.at),
                  })
                : t('adminCash.day.status.signedNoName', {
                    time: clock.dateTime(summary.signOff.at),
                  })
              : summary.open
                ? t('adminCash.day.status.open')
                : t('adminCash.day.status.pending')}
          </p>
          {summary.signOff?.note && <p className={styles.muted}>{summary.signOff.note}</p>}
          <p className={styles.dayCounts}>
            {[
              t.plural('adminCash.day.closedCount', closed.length),
              openCount > 0 && t.plural('adminCash.day.openCount', openCount),
              summary.needsReview > 0 && t.plural('adminCash.day.needsReview', summary.needsReview),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {closed.length > 0 && (
          <div className={styles.block}>
            <h3 className={styles.blockTitle}>{t('adminCash.day.cashTitle')}</h3>
            <dl className={styles.compare}>
              <div>
                <dt>{t('adminCash.day.expected')}</dt>
                <dd>{money.format(result.expected)}</dd>
              </div>
              <div>
                <dt>{t('adminCash.day.counted')}</dt>
                <dd>{money.format(result.counted)}</dd>
              </div>
              <div className={styles[differenceKind(result.difference)]}>
                <dt>{t('adminCash.day.difference')}</dt>
                <dd>
                  {result.difference === 0
                    ? t('adminCash.close.match')
                    : result.difference < 0
                      ? t('adminCash.close.short', { amount: money.format(-result.difference) })
                      : t('adminCash.close.over', { amount: money.format(result.difference) })}
                </dd>
              </div>
            </dl>
            {openCount > 0 && (
              <p className={styles.muted}>{t.plural('adminCash.day.openNote', openCount)}</p>
            )}
          </div>
        )}

        <details className={styles.fold}>
          <summary>{t('adminCash.day.flowTitle')}</summary>
          <SumRows
            rows={[
              { label: t('adminCash.current.float'), value: money.format(summary.cash.float) },
              { label: t('adminCash.current.taken'), value: money.format(summary.cash.taken) },
              {
                label: t('adminCash.current.refunded'),
                value: money.format(-summary.cash.refunded),
              },
              { label: t('adminCash.current.paidIn'), value: money.format(summary.cash.paidIn) },
              {
                label: t('adminCash.current.paidOut'),
                value: money.format(-summary.cash.paidOut),
              },
            ]}
          />
        </details>

        {summary.methods.length > 0 && (
          <details className={styles.fold}>
            <summary>
              {t('adminCash.day.methodsTitle', {
                ways: waysLabel(summary.methods.map((m) => m.method)),
              })}
            </summary>
            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t('adminCash.day.way')}</th>
                    <th scope="col">{t('adminCash.day.expected')}</th>
                    <th scope="col">{t('adminCash.day.counted')}</th>
                    <th scope="col">{t('adminCash.day.difference')}</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.methods.map((m) => (
                    <tr key={m.method}>
                      <th scope="row">{methodName(m.method)}</th>
                      <td>{money.format(m.expected)}</td>
                      <td>
                        {m.counted !== undefined
                          ? money.format(m.counted)
                          : t('adminCash.close.notChecked')}
                      </td>
                      <td
                        className={
                          m.difference !== undefined
                            ? styles[differenceKind(m.difference)]
                            : undefined
                        }
                      >
                        {m.difference !== undefined ? money.format(m.difference) : '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        {isToday && (
          <details className={styles.fold}>
            <summary>
              {t('adminCash.day.sessionsCount', { count: summary.sessions.length })}
            </summary>
            {drawers}
          </details>
        )}

        {can('cash.review') && !summary.signOff && (
          <div className={cx(styles.block, styles.signBox)}>
            <p className={styles.muted}>{t('adminCash.day.signOffBody')}</p>
            <Textarea
              id={`day-sign-note-${day}`}
              label={t('adminCash.day.signOffNote')}
              optional
              rows={2}
              maxLength={300}
              placeholder={t('adminCash.day.signOffPlaceholder')}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <Button
              block
              iconStart="check"
              disabled={summary.open}
              loading={signOff.isPending}
              onClick={sign}
            >
              {isToday ? t('adminCash.day.signOffToday') : t('adminCash.day.signOff')}
            </Button>
          </div>
        )}
      </section>

      {!isToday && (
        <section className={styles.block} aria-labelledby={`day-sessions-${day}`}>
          <h3 id={`day-sessions-${day}`} className={styles.blockTitle}>
            {t('adminCash.day.sessionsTitle')}
          </h3>
          {drawers}
        </section>
      )}
    </div>
  );
}
