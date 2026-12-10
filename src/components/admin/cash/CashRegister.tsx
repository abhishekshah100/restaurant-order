'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import type { CashMovement, CashOrderEntry, CashSession } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useCashRegister, useContent } from '@/api/hooks';
import { useOpenRegister } from '@/api/mutations';
import { useNow } from '@/hooks/useNow';
import { Button, Icon, Tabs } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { cx } from '@/lib/cx';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { CashAmountField, useCashAmount } from './CashAmountField';
import { CashDayEnd } from './CashDayEnd';
import { CashReports } from './CashReports';
import styles from './CashRegister.module.css';

const CashMoveDialog = dynamic(() => import('./CashMoveDialog').then((m) => m.CashMoveDialog), {
  ssr: false,
});
const CloseRegisterDialog = dynamic(
  () => import('./CloseRegisterDialog').then((m) => m.CloseRegisterDialog),
  { ssr: false },
);
const ReverseMoveDialog = dynamic(
  () => import('./ReverseMoveDialog').then((m) => m.ReverseMoveDialog),
  { ssr: false },
);
const EditFloatDialog = dynamic(() => import('./EditFloatDialog').then((m) => m.EditFloatDialog), {
  ssr: false,
});
const CashSessionDialog = dynamic(
  () => import('./CashSessionDialog').then((m) => m.CashSessionDialog),
  { ssr: false },
);

/**
 * The cash in and out of a session, newest first, in one list: what orders paid in cash (each
 * with its order) and gave back, and the cash added or taken out by hand. Orders' amounts only
 * come with the drawer's sums (`orderCash`): a cashier counting blind sees how many there were.
 * Entries added by hand show a correction ("Edited by Asha · was ₹500") and a reversal (struck
 * through, who and why); with `onEdit` / `onReverse` (the open drawer, for staff who run and review it)
 * each one but a booking's deposit has Edit and Reverse.
 */
export function MovementList({
  session,
  onEdit,
  onReverse,
}: {
  session: CashSession;
  onEdit?: (movement: CashMovement) => void;
  onReverse?: (movement: CashMovement) => void;
}) {
  const t = useContent('common');
  const entries: ({ at: string; move: CashMovement } | { at: string; order: CashOrderEntry })[] = [
    ...session.movements.map((m) => ({ at: m.at, move: m })),
    ...(session.orderCash ?? []).map((o) => ({ at: o.at, order: o })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  // Orders paid in cash while the list doesn't show them (counting blind): how many.
  const hidden = session.orderCash ? 0 : (session.orderCashCount ?? 0);
  return (
    <section className={styles.block} aria-labelledby={`moves-${session.id}`}>
      <h3 id={`moves-${session.id}`} className={styles.blockTitle}>
        {entries.length > 0
          ? t('adminCash.movements.titleCount', { count: entries.length })
          : t('adminCash.movements.title')}
      </h3>
      {hidden > 0 && (
        <p className={styles.muted}>{t.plural('adminCash.movements.hiddenOrders', hidden)}</p>
      )}
      {entries.length === 0 ? (
        hidden === 0 && <p className={styles.muted}>{t('adminCash.movements.none')}</p>
      ) : (
        <ul className={styles.moves}>
          {entries.map((e) =>
            'move' in e ? (
              <MoveRow key={e.move.id} m={e.move} onEdit={onEdit} onReverse={onReverse} />
            ) : (
              <OrderCashRow key={e.order.id} o={e.order} />
            ),
          )}
        </ul>
      )}
    </section>
  );
}

/** Cash an order paid in (its tip in it) or was given back. */
function OrderCashRow({ o }: { o: CashOrderEntry }) {
  const t = useContent('common');
  const { money, clock } = useAdminWorkspace();
  const refund = o.kind === 'refund';
  const where =
    o.table !== undefined
      ? t('adminCash.movements.orderTable', { order: o.order, table: o.table })
      : t('adminCash.movements.orderMode', { order: o.order, mode: t(`modes.${o.mode}`) });
  return (
    <li className={styles.move}>
      <span className={cx(styles.moveIcon, refund && styles.out)} aria-hidden="true">
        <Icon name={refund ? 'minus' : 'receipt'} size="xs" />
      </span>
      <span className={styles.moveBody}>
        <span className={styles.moveTitle}>{where}</span>
        <span className={styles.muted}>
          {[
            t(refund ? 'adminCash.movements.refund' : 'adminCash.movements.payment'),
            clock.time(o.at),
            o.by && t('adminCash.movements.by', { name: o.by }),
            o.tip && t('adminCash.movements.tip', { amount: money.format(o.tip) }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className={styles.moveEnd}>
        <span className={styles.moveAmount}>{money.format(refund ? -o.amount : o.amount)}</span>
      </span>
    </li>
  );
}

/** Cash added or taken out by hand, with its correction and reversal, and Edit · Reverse. */
function MoveRow({
  m,
  onEdit,
  onReverse,
}: {
  m: CashMovement;
  onEdit?: (movement: CashMovement) => void;
  onReverse?: (movement: CashMovement) => void;
}) {
  const t = useContent('common');
  const { money, clock } = useAdminWorkspace();
  const reason = t(`adminCash.reasons.${m.reason}`);
  const changeable = !m.reversed && m.reason !== 'deposit';
  let edited: string | null = null;
  if (m.edited) {
    const was = m.edited.wasReason
      ? t('adminCash.edit.wasReason', {
          amount: money.format(m.edited.was),
          reason: t(`adminCash.reasons.${m.edited.wasReason}`),
        })
      : t('adminCash.edit.was', { amount: money.format(m.edited.was) });
    edited = [
      m.edited.by ? t('adminCash.edit.byName', { name: m.edited.by }) : t('adminCash.edit.edited'),
      clock.time(m.edited.at),
      was,
    ].join(' · ');
  }
  return (
    <li className={cx(styles.move, m.reversed && styles.moveReversed)}>
      <span className={cx(styles.moveIcon, m.kind === 'out' && styles.out)} aria-hidden="true">
        <Icon name={m.kind === 'in' ? 'plus' : 'minus'} size="xs" />
      </span>
      <span className={styles.moveBody}>
        <span className={styles.moveTitle}>{reason}</span>
        <span className={styles.muted}>
          {[clock.time(m.at), m.by && t('adminCash.movements.by', { name: m.by }), m.note]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {edited && <span className={styles.editedLine}>{edited}</span>}
        {m.reversed && (
          <span className={styles.reversedLine}>
            {[
              m.reversed.by
                ? t('adminCash.reverse.byName', { name: m.reversed.by })
                : t('adminCash.reverse.reversed'),
              clock.time(m.reversed.at),
              m.reversed.note,
            ].join(' · ')}
          </span>
        )}
      </span>
      <span className={styles.moveEnd}>
        <span className={styles.moveAmount}>
          {money.format(m.kind === 'in' ? m.amount : -m.amount)}
        </span>
        {changeable && (onEdit || onReverse) && (
          <span className={styles.moveActions}>
            {onEdit && (
              <button
                type="button"
                className={styles.linkButton}
                aria-label={t('adminCash.edit.label', { amount: money.format(m.amount), reason })}
                onClick={() => onEdit(m)}
              >
                {t('adminCash.edit.action')}
              </button>
            )}
            {onReverse && (
              <button
                type="button"
                className={styles.linkButton}
                aria-label={t('adminCash.reverse.label', {
                  amount: money.format(m.amount),
                  reason,
                })}
                onClick={() => onReverse(m)}
              >
                {t('adminCash.reverse.action')}
              </button>
            )}
          </span>
        )}
      </span>
    </li>
  );
}

/**
 * The drawer's opening balance, with its correction ("Changed by Asha · was ₹200 · typo") and,
 * for staff who run the open drawer, Edit.
 */
function OpeningBalance({ session, onEdit }: { session: CashSession; onEdit?: () => void }) {
  const t = useContent('common');
  const { money, clock } = useAdminWorkspace();
  const e = session.floatEdited;
  return (
    <div className={styles.floatRow}>
      <span className={styles.floatText}>
        <span className={styles.muted}>{t('adminCash.float.label')}</span>
        <strong className={styles.moveAmount}>{money.format(session.float)}</strong>
        {e && (
          <span className={styles.editedLine}>
            {[
              e.by ? t('adminCash.float.byName', { name: e.by }) : t('adminCash.float.changed'),
              clock.time(e.at),
              t('adminCash.edit.was', { amount: money.format(e.was) }),
              e.note,
            ].join(' · ')}
          </span>
        )}
      </span>
      {onEdit && (
        <button
          type="button"
          className={styles.linkButton}
          aria-label={t('adminCash.float.editLabel', { amount: money.format(session.float) })}
          onClick={onEdit}
        >
          {t('adminCash.edit.action')}
        </button>
      )}
    </div>
  );
}

/** Closed: open the drawer with the cash in it (an amount, notes on a tap, or the last count). */
function OpenRegister({ lastCounted }: { lastCounted?: number }) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const open = useOpenRegister();
  const cash = useCashAmount();
  // Open was tried with no amount: the box says so.
  const [tried, setTried] = useState(false);
  const submit = () => {
    setTried(true);
    if (cash.amount === null) return;
    open.mutate(
      {
        branchId: branch.id,
        body: { float: cash.amount, ...(cash.counted ? { count: cash.counted } : {}) },
      },
      {
        onSuccess: (session) =>
          showToast(t('adminCash.open.done', { amount: money.format(session.float) }), {
            tone: 'success',
          }),
        onError: (error) =>
          showToast(
            isApiError(error, 'register_open')
              ? t('adminCash.open.exists')
              : failedMessage(t, error, t('adminCash.errors.failed')),
            { tone: 'error' },
          ),
      },
    );
  };
  return (
    <section className={cx(styles.card, styles.startCard)} aria-labelledby="cash-open-title">
      <div className={styles.startHead}>
        <span className={styles.startIcon} aria-hidden="true">
          <Icon name="cash" size="md" />
        </span>
        <div>
          <h2 id="cash-open-title" className={styles.cardTitle}>
            {t('adminCash.open.title')}
          </h2>
          <p className={styles.muted}>{t('adminCash.open.body')}</p>
        </div>
      </div>
      <CashAmountField
        id="cash-open"
        label={t('adminCash.open.float')}
        cash={cash}
        error={tried && cash.amount === null ? t('adminCash.errors.drawer') : undefined}
        suggestion={
          lastCounted !== undefined
            ? {
                label: t('adminCash.open.useLast', { amount: money.format(lastCounted) }),
                amount: lastCounted,
              }
            : undefined
        }
      />
      <Button block iconStart="check" loading={open.isPending} onClick={submit}>
        {cash.amount !== null
          ? t('adminCash.open.confirmAmount', { amount: money.format(cash.amount) })
          : t('adminCash.open.confirm')}
      </Button>
    </section>
  );
}

/** How the drawer's cash adds up: start + bills − given back + added − taken out = should be. */
export function CashEquation({ session }: { session: CashSession }) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const totals = session.totals;
  if (!totals) return null;
  const terms: { key: string; sign: '' | '+' | '−'; label: string; value: number }[] = [
    { key: 'float', sign: '', label: t('adminCash.current.float'), value: session.float },
    { key: 'taken', sign: '+', label: t('adminCash.current.taken'), value: totals.taken },
    { key: 'refunded', sign: '−', label: t('adminCash.current.refunded'), value: totals.refunded },
    { key: 'paidIn', sign: '+', label: t('adminCash.current.paidIn'), value: totals.paidIn },
    { key: 'paidOut', sign: '−', label: t('adminCash.current.paidOut'), value: totals.paidOut },
  ];
  return (
    <ol className={styles.equation} aria-label={t('adminCash.current.equation')}>
      {terms
        .filter((term) => term.key === 'float' || term.key === 'taken' || term.value > 0)
        .map((term) => (
          <li key={term.key} className={styles.term}>
            {term.sign && (
              <span className={styles.sign} aria-hidden="true">
                {term.sign}
              </span>
            )}
            <span className={styles.termBody}>
              <span className={styles.termLabel}>{term.label}</span>
              <span className={styles.termValue}>{money.format(term.value)}</span>
            </span>
          </li>
        ))}
    </ol>
  );
}

/**
 * /admin/dashboard/cash/: the branch's cash drawer, on two tabs.
 * - Today. Closed: Open the drawer (type the cash in it, count notes on a tap, or the last count
 *   in one tap). Open: who opened it and when (and a warning when it was left open from an
 *   earlier day), what should be in it with how that adds up folded under it (for staff who see
 *   reports: the close count is blind for the rest), the opening balance (Edit), Add cash / Take
 *   cash out and one wide Close drawer, and the cash in and out (orders' cash with the sums;
 *   Edit and Reverse on what was added by hand), open. Under it, Today so far once a drawer has
 *   closed today (did the cash match, card and the other ways, the drawers, Sign off).
 * - History: the days (pick a range, tap a day for it in full), who closed the drawers, the latest
 *   drawers and the allowed difference.
 * Backend only.
 */
export function CashRegister() {
  const t = useContent('common');
  const { branch, clock, money, can } = useAdminWorkspace();
  const backend = isBackendEnabled();
  const query = useCashRegister(branch.id, backend);
  const runs = can('cash.manage');
  // Undoing or correcting an entry, or the opening balance: a manager's too (cash.review).
  const corrects = runs && can('cash.review');
  const [tab, setTab] = useState<'today' | 'history'>('today');
  const [moving, setMoving] = useState<'in' | 'out' | null>(null);
  // A cash in or out, or the opening balance, being corrected (its dialog open).
  const [editing, setEditing] = useState<CashMovement | null>(null);
  const [editingFloat, setEditingFloat] = useState(false);
  // Closing the drawer: its dialog stays for the "closed" screen (the drawer no longer current).
  const [closing, setClosing] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  // A wrong cash in or out being reversed (its dialog open).
  const [reversing, setReversing] = useState<CashMovement | null>(null);
  const today = clock.dayKey(useNow() ?? new Date());

  let body;
  if (!backend) {
    body = <p className={styles.card}>{t('adminCash.backendOnly')}</p>;
  } else if (query.isError) {
    body = (
      <div className={styles.card}>
        <p>{t('adminCash.failed')}</p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('adminCash.retry')}
        </Button>
      </div>
    );
  } else if (!query.data) {
    body = (
      <p className={styles.muted} aria-busy="true">
        {t('adminCash.loading')}
      </p>
    );
  } else if (tab === 'history') {
    body = (
      <CashReports today={today} limit={query.data.differenceLimit} onOpenSession={setViewing} />
    );
  } else {
    const { current, lastCounted } = query.data;
    const stale = current && clock.dayKey(current.openedAt) < today;
    body = (
      <>
        {current ? (
          <section
            className={cx(styles.card, styles.drawerCard)}
            aria-labelledby="cash-current-title"
          >
            <div className={styles.drawerHead}>
              <span className={styles.liveDot} aria-hidden="true" />
              <div className={styles.drawerWho}>
                <h2 id="cash-current-title" className={styles.cardTitle}>
                  {t('adminCash.drawerNow')}
                  <span className={cx(styles.chip, styles.isOpen)}>
                    {t('adminCash.status.open')}
                  </span>
                </h2>
                <p className={styles.muted}>
                  {current.openedBy
                    ? t('adminCash.openedBy', {
                        time: clock.dateTime(current.openedAt),
                        name: current.openedBy,
                      })
                    : t('adminCash.opened', { time: clock.dateTime(current.openedAt) })}
                </p>
              </div>
            </div>

            <OpeningBalance
              session={current}
              onEdit={corrects ? () => setEditingFloat(true) : undefined}
            />

            {stale && (
              <p className={styles.stale} role="alert">
                <Icon name="alert" size="sm" />
                {t('adminCash.stale', { date: clock.date(current.openedAt) })}
              </p>
            )}

            {current.totals ? (
              <div className={styles.expectedBox}>
                <p className={styles.expectedLabel}>{t('adminCash.current.expected')}</p>
                <p className={styles.expectedValue}>{money.format(current.totals.expected)}</p>
                <details className={styles.sum}>
                  <summary>{t('adminCash.current.equation')}</summary>
                  <CashEquation session={current} />
                </details>
              </div>
            ) : (
              <p className={styles.blindNote}>
                <Icon name="lock" size="xs" />
                {t('adminCash.current.blind')}
              </p>
            )}

            {runs && (
              <div className={styles.tiles}>
                <button type="button" className={styles.tile} onClick={() => setMoving('in')}>
                  <span className={cx(styles.tileIcon, styles.tileIn)} aria-hidden="true">
                    <Icon name="plus" size="sm" />
                  </span>
                  <span className={styles.tileText}>
                    <strong>{t('adminCash.actions.payIn')}</strong>
                    <span>{t('adminCash.actions.payInHint')}</span>
                  </span>
                </button>
                <button type="button" className={styles.tile} onClick={() => setMoving('out')}>
                  <span className={cx(styles.tileIcon, styles.tileOut)} aria-hidden="true">
                    <Icon name="minus" size="sm" />
                  </span>
                  <span className={styles.tileText}>
                    <strong>{t('adminCash.actions.payOut')}</strong>
                    <span>{t('adminCash.actions.payOutHint')}</span>
                  </span>
                </button>
                <button
                  type="button"
                  className={cx(styles.tile, styles.tileMain)}
                  onClick={() => setClosing(true)}
                >
                  <span className={styles.tileIcon} aria-hidden="true">
                    <Icon name="lock" size="sm" />
                  </span>
                  <span className={styles.tileText}>
                    <strong>{t('adminCash.actions.close')}</strong>
                    <span>{t('adminCash.actions.closeHint')}</span>
                  </span>
                </button>
              </div>
            )}
            <MovementList
              session={current}
              onEdit={corrects ? setEditing : undefined}
              onReverse={corrects ? setReversing : undefined}
            />
          </section>
        ) : runs ? (
          <OpenRegister lastCounted={lastCounted} />
        ) : (
          <p className={styles.card}>{t('adminCash.status.closed')}</p>
        )}

        <CashDayEnd day={today} onOpenSession={setViewing} />

        {moving && <CashMoveDialog kind={moving} onClose={() => setMoving(null)} />}
        {editing && (
          <CashMoveDialog kind={editing.kind} editing={editing} onClose={() => setEditing(null)} />
        )}
        {editingFloat && current && (
          <EditFloatDialog session={current} onClose={() => setEditingFloat(false)} />
        )}
        {closing && <CloseRegisterDialog onClose={() => setClosing(false)} />}
        {reversing && <ReverseMoveDialog movement={reversing} onClose={() => setReversing(null)} />}
      </>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{t('adminCash.title')}</h1>
        <p className={styles.muted}>{t('adminCash.subtitle')}</p>
      </header>
      {backend && (
        <Tabs
          label={t('adminCash.tabs.label')}
          value={tab}
          onChange={(id) => setTab(id as 'today' | 'history')}
          items={[
            { id: 'today', label: t('adminCash.tabs.today') },
            { id: 'history', label: t('adminCash.tabs.history') },
          ]}
        />
      )}
      {body}
      {viewing && <CashSessionDialog id={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
