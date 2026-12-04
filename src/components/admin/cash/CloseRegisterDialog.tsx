'use client';

import { useState } from 'react';
import type { CashSession } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useCloseRegister } from '@/api/mutations';
import { Button, Dialog, Icon, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { differenceKind } from '@/lib/cashRegister';
import { cx } from '@/lib/cx';
import type { Price } from '@/types/menu';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CashAmountField, useCashAmount } from './CashAmountField';
import { useCashPrint } from './CashPrint';
import { useWaysLabel } from './useWaysLabel';
import styles from './CashRegister.module.css';

/**
 * Closing the drawer, blind, on one screen: the cash in the drawer (an amount, or note by note),
 * the card machine's and UPI app's totals folded under it (optional), then Check my count. A
 * count that matches closes the drawer at once ("Everything matched"); one that doesn't shows
 * what should have been there, by how much it's short or extra, and closes with what happened
 * (or is counted again). Once closed: how it came out, and Print close report or Done.
 */
export function CloseRegisterDialog({ onClose }: { onClose: () => void }) {
  const t = useContent('common');
  const { branch, money, region } = useAdminWorkspace();
  const { amount: format, methodName } = usePaymentText();
  const waysLabel = useWaysLabel();
  // The other ways staff take in person, each checked against its own total (optional).
  const ways = region.payments.atTable.filter((m) => m !== 'cash');
  const [totals, setTotals] = useState<Readonly<Record<string, string>>>({});
  const checked = ways.flatMap((method) => {
    const counted = parseAmount(totals[method] ?? '');
    return counted === null ? [] : [{ method, counted }];
  });
  const { showToast } = useToast();
  const close = useCloseRegister();
  const print = useCashPrint();
  // The drawer as it closed: the last screen (how it came out, Print close report).
  const [done, setDone] = useState<CashSession | null>(null);
  const cash = useCashAmount();
  // The server's answer to a count that differs: what was expected, and by how much.
  const [differs, setDiffers] = useState<{
    expected: Price;
    difference: Price;
    methods: { method: string; expected: Price; difference: Price }[];
  } | null>(null);
  const [note, setNote] = useState('');
  // Card and UPI totals stay folded until opened (optional).
  const [showWays, setShowWays] = useState(false);
  // Check / Close was tried: a missing amount or reason says so.
  const [tried, setTried] = useState(false);

  const submit = () => {
    setTried(true);
    if (cash.amount === null || (differs && note.trim() === '')) return;
    const methods = checked;
    close.mutate(
      {
        branchId: branch.id,
        body: {
          counted: cash.amount,
          ...(cash.counted ? { count: cash.counted } : {}),
          ...(methods.length > 0 ? { methods } : {}),
          ...(differs && note.trim() ? { note: note.trim() } : {}),
        },
      },
      {
        onSuccess: (closed) => setDone(closed),
        onError: (error) => {
          if (isApiError(error, 'count_differs')) {
            setDiffers({
              expected: error.body?.expected ?? 0,
              difference: error.body?.difference ?? 0,
              methods: error.body?.methods ?? [],
            });
            return;
          }
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminCash.errors.closed')
              : failedMessage(t, error, t('adminCash.errors.failed')),
            { tone: 'error' },
          );
        },
      },
    );
  };

  const kind = differs ? differenceKind(differs.difference) : 'match';
  // How each way came out, for the verdict: the cash first, then any way that's off.
  const off = differs ? differs.methods.filter((m) => m.difference !== 0) : [];

  if (done) {
    const difference = done.difference ?? 0;
    const doneKind = differenceKind(difference);
    return (
      <Dialog
        open
        onClose={onClose}
        presentation="adaptive"
        title={t('adminCash.close.doneTitle')}
        footer={
          <div className={styles.actions}>
            <Button variant="secondary" onClick={onClose}>
              {t('adminCash.close.finish')}
            </Button>
            <Button iconStart="printer" onClick={() => print.session(done)}>
              {t('adminCash.print.sessionAction')}
            </Button>
          </div>
        }
      >
        <div className={styles.form}>
          <p className={cx(styles.verdict, styles[doneKind])} role="status">
            {doneKind === 'match'
              ? t('adminCash.close.doneMatch')
              : t('adminCash.close.doneDiff', {
                  result:
                    doneKind === 'short'
                      ? t('adminCash.close.short', { amount: money.format(-difference) })
                      : t('adminCash.close.over', { amount: money.format(difference) }),
                })}
          </p>
          <p className={styles.muted}>{t('adminCash.close.doneHint')}</p>
        </div>
        {print.sheet}
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminCash.close.title')}
      footer={
        differs ? (
          <div className={styles.actions}>
            <Button
              variant="secondary"
              onClick={() => {
                setDiffers(null);
                setNote('');
                setTried(false);
                cash.reset();
              }}
            >
              {t('adminCash.close.recount')}
            </Button>
            <Button iconStart="lock" loading={close.isPending} onClick={submit}>
              {t('adminCash.close.confirm')}
            </Button>
          </div>
        ) : (
          <Button block iconStart="check" loading={close.isPending} onClick={submit}>
            {t('adminCash.close.check')}
          </Button>
        )
      }
    >
      <div className={styles.form}>
        {differs ? (
          <>
            <div
              className={cx(
                styles.result,
                styles[kind === 'match' ? differenceKind(off[0]?.difference ?? 0) : kind],
              )}
              role="status"
            >
              <p className={styles.resultTitle}>
                <Icon name="alert" size="sm" />
                {t('adminCash.close.resultTitle')}
              </p>
              <ul className={styles.resultLines}>
                {kind !== 'match' && (
                  <li>
                    {t(
                      kind === 'short'
                        ? 'adminCash.close.resultShort'
                        : 'adminCash.close.resultOver',
                      {
                        way: t('adminCash.close.cashRow'),
                        amount: money.format(Math.abs(differs.difference)),
                      },
                    )}
                  </li>
                )}
                {off.map((m) => (
                  <li key={m.method}>
                    {t(
                      m.difference < 0
                        ? 'adminCash.close.resultShort'
                        : 'adminCash.close.resultOver',
                      {
                        way: methodName(m.method),
                        amount: format(Math.abs(m.difference)),
                      },
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{t('adminCash.day.way')}</th>
                  <th scope="col">{t('adminCash.close.expected')}</th>
                  <th scope="col">{t('adminCash.close.countedRow')}</th>
                  <th scope="col">{t('adminCash.close.difference')}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{t('adminCash.close.cashRow')}</th>
                  <td>{money.format(differs.expected)}</td>
                  <td>{money.format(cash.amount ?? 0)}</td>
                  <td className={styles[differenceKind(differs.difference)]}>
                    {money.format(differs.difference)}
                  </td>
                </tr>
                {differs.methods.map((m) => (
                  <tr key={m.method}>
                    <th scope="row">{methodName(m.method)}</th>
                    <td>{format(m.expected)}</td>
                    <td>{format(m.expected + m.difference)}</td>
                    <td className={styles[differenceKind(m.difference)]}>{format(m.difference)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Textarea
              id="cash-close-why"
              label={t('adminCash.close.why')}
              hint={t('adminCash.close.whyHint')}
              rows={2}
              maxLength={300}
              placeholder={t('adminCash.close.whyPlaceholder')}
              value={note}
              error={tried && note.trim() === '' ? t('adminCash.errors.happened') : undefined}
              onChange={(event) => setNote(event.target.value)}
            />
          </>
        ) : (
          <>
            <p className={styles.muted}>{t('adminCash.close.countBody')}</p>
            <CashAmountField
              id="cash-close"
              label={t('adminCash.close.counted')}
              cash={cash}
              error={tried && cash.amount === null ? t('adminCash.errors.drawer') : undefined}
            />
            {ways.length > 0 && (
              <details
                className={styles.flow}
                open={showWays}
                onToggle={(event) => setShowWays(event.currentTarget.open)}
              >
                <summary>{t('adminCash.close.methodsTitle', { ways: waysLabel(ways) })}</summary>
                <div className={styles.block}>
                  <p className={styles.muted}>{t('adminCash.close.methodsBody')}</p>
                  {ways.map((method) => (
                    <AmountInput
                      key={method}
                      id={`cash-close-${method}`}
                      label={t('adminCash.close.methodTotal', { method: methodName(method) })}
                      symbol={region.currency.symbol}
                      value={totals[method] ?? ''}
                      onChange={(value) => setTotals({ ...totals, [method]: value })}
                      compact
                    />
                  ))}
                </div>
              </details>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
