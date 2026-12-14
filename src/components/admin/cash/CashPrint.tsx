'use client';

import type { CashReport, CashSession, CashSessionSummary, DrawerCount } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { useAdminName } from '@/hooks/useAdminSession';
import { differenceKind } from '@/lib/cashRegister';
import { cx } from '@/lib/cx';
import { fileDay } from '@/lib/clock';
import { downloadXlsx, toXlsxBook, type Cell } from '@/lib/xlsx';
import type { Price } from '@/types/menu';
import { PrintHead } from '../payments/PaymentDocs';
import { usePaymentPrint } from '../payments/PaymentPrint';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useDrawerName } from './useDrawerName';
import { useWaysLabel } from './useWaysLabel';
import print from '../payments/PaymentPrint.module.css';
import own from './CashPrint.module.css';

/*
 * The cash register on paper and in Excel: a drawer's close report (Z-report), and History for
 * the dates picked (printed, or as an Excel workbook). Both use what's already on screen.
 */

/** "Matches", "₹50 short", "₹20 extra". */
function useResultText() {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  return (difference: Price) => {
    const kind = differenceKind(difference);
    return kind === 'match'
      ? t('adminCash.close.match')
      : kind === 'short'
        ? t('adminCash.close.short', { amount: money.format(-difference) })
        : t('adminCash.close.over', { amount: money.format(difference) });
  };
}

/** A drawer's check, in words: Needs a check, Checked, or nothing. */
function useCheckText() {
  const t = useContent('common');
  return (s: Pick<CashSessionSummary, 'overLimit' | 'checked'>) =>
    !s.overLimit ? '' : s.checked ? t('adminCash.checked') : t('adminCash.needsReview');
}

/** A day's status, in words: how many need a check, signed off, or not signed off. */
function useDayStatusText() {
  const t = useContent('common');
  return (d: CashReport['days'][number]) =>
    d.needsReview > 0
      ? t.plural('adminCash.day.needsReview', d.needsReview)
      : d.signedOff
        ? t('adminCash.report.signed')
        : t('adminCash.report.notSigned');
}

/** "Printed 2 Dec 2026, 10:12 PM by Asha". */
function Printed() {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const name = useAdminName();
  return (
    <p className={print.muted}>
      {t('adminPayments.report.printed', { time: clock.dateTime(new Date()), name: name ?? '' })}
    </p>
  );
}

function CountTable({ title, count }: { title: string; count: DrawerCount }) {
  const t = useContent('common');
  const { money, region } = useAdminWorkspace();
  return (
    <div>
      <p className={own.countTitle}>{title}</p>
      <table className={print.table}>
        <tbody>
          {count.map((c) => (
            <tr key={c.value}>
              <td>
                {t('adminCash.session.countLine', {
                  value: `${region.currency.symbol}${String(c.value)}`,
                  quantity: c.quantity,
                })}
              </td>
              <td className={print.num}>{money.format(c.value * c.quantity)}</td>
            </tr>
          ))}
          <tr className={own.total}>
            <td>{t('adminCash.print.total')}</td>
            <td className={print.num}>
              {money.format(count.reduce((sum, c) => sum + c.value * c.quantity, 0))}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/**
 * A drawer's close report: when it opened and closed and who; how the cash adds up to what
 * should have been there, what was counted, and the difference with what happened; card and
 * the other ways; the cash added or taken out; the notes and coins counted; two signatures.
 */
function CashSessionDoc({ session: s }: { session: CashSession }) {
  const t = useContent('common');
  const name = useDrawerName();
  const { branch, money, clock } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const waysLabel = useWaysLabel();
  const result = useResultText();
  const closed = s.closedAt !== undefined;
  const who = (time: string, name?: string) =>
    name ? `${clock.dateTime(time)} · ${name}` : clock.dateTime(time);
  const totals = s.totals;

  return (
    <article className={print.report}>
      <PrintHead
        title={closed ? t('adminCash.print.sessionTitle') : t('adminCash.print.openTitle')}
      />
      <p className={print.muted}>
        {t('adminCash.print.sessionLine', {
          branch: branch.shortName,
          when: name.when(s),
          number: s.number,
        })}
      </p>
      <Printed />

      <h2 className={print.section}>{t('adminCash.print.summary')}</h2>
      <dl className={print.grid}>
        <div>
          <dt>{t('adminCash.session.opened')}</dt>
          <dd className={own.small}>{who(s.openedAt, s.openedBy)}</dd>
        </div>
        <div>
          <dt>{t('adminCash.session.closed')}</dt>
          <dd className={own.small}>
            {s.closedAt ? who(s.closedAt, s.closedBy) : t('adminCash.session.stillOpen')}
          </dd>
        </div>
        {s.counted !== undefined && (
          <div>
            <dt>{t('adminCash.close.countedRow')}</dt>
            <dd>{money.format(s.counted)}</dd>
          </div>
        )}
        {s.difference !== undefined && (
          <div>
            <dt>{t('adminCash.close.difference')}</dt>
            <dd>{result(s.difference)}</dd>
          </div>
        )}
      </dl>

      {totals && (
        <>
          <h2 className={print.section}>{t('adminCash.session.howItAddsUp')}</h2>
          <table className={print.table}>
            <tbody>
              {(
                [
                  [t('adminCash.current.float'), s.float],
                  [t('adminCash.current.taken'), totals.taken],
                  [t('adminCash.current.refunded'), -totals.refunded],
                  [t('adminCash.current.paidIn'), totals.paidIn],
                  [t('adminCash.current.paidOut'), -totals.paidOut],
                ] as const
              ).map(([label, value]) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td className={print.num}>{money.format(value)}</td>
                </tr>
              ))}
              <tr className={own.total}>
                <td>{t('adminCash.close.expected')}</td>
                <td className={print.num}>{money.format(totals.expected)}</td>
              </tr>
              {s.counted !== undefined && (
                <tr>
                  <td>{t('adminCash.close.countedRow')}</td>
                  <td className={print.num}>{money.format(s.counted)}</td>
                </tr>
              )}
              {s.difference !== undefined && (
                <tr className={own.total}>
                  <td>{t('adminCash.close.difference')}</td>
                  <td className={print.num}>{result(s.difference)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}

      {(s.note || s.checked) && (
        <div className={own.notes}>
          {s.note && (
            <p>
              <strong>{t('adminCash.session.note')}: </strong>
              {s.note}
            </p>
          )}
          {s.checked && (
            <p>
              <strong>
                {s.checked.by
                  ? t('adminCash.session.checked', {
                      name: s.checked.by,
                      time: clock.dateTime(s.checked.at),
                    })
                  : t('adminCash.session.checkedNoName', { time: clock.dateTime(s.checked.at) })}
              </strong>
              {s.checked.note ? ` — ${s.checked.note}` : ''}
            </p>
          )}
        </div>
      )}

      {s.methods && s.methods.length > 0 && (
        <>
          <h2 className={print.section}>
            {t('adminCash.session.methods', {
              ways: waysLabel(s.methods.map((m) => m.method)),
            })}
          </h2>
          <table className={print.table}>
            <thead>
              <tr>
                <th>{t('adminCash.day.way')}</th>
                <th className={print.num}>{t('adminCash.close.expected')}</th>
                <th className={print.num}>{t('adminCash.close.countedRow')}</th>
                <th className={print.num}>{t('adminCash.close.difference')}</th>
              </tr>
            </thead>
            <tbody>
              {s.methods.map((m) => (
                <tr key={m.method}>
                  <td>{methodName(m.method)}</td>
                  <td className={print.num}>{money.format(m.expected)}</td>
                  <td className={print.num}>
                    {m.counted !== undefined
                      ? money.format(m.counted)
                      : t('adminCash.close.notChecked')}
                  </td>
                  <td className={print.num}>
                    {m.difference !== undefined ? money.format(m.difference) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2 className={print.section}>{t('adminCash.movements.title')}</h2>
      {s.movements.length === 0 && !s.orderCash?.length ? (
        <p className={print.muted}>{t('adminCash.movements.none')}</p>
      ) : (
        <table className={print.table}>
          <thead>
            <tr>
              <th>{t('adminPayments.report.columns.time')}</th>
              <th>{t('adminPayments.report.columns.reason')}</th>
              <th>{t('adminPayments.report.columns.by')}</th>
              <th className={print.num}>{t('adminPayments.report.columns.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {[
              ...s.movements.map((m) => ({
                key: m.id,
                at: m.at,
                row: (
                  <>
                    <td>
                      {t(`adminCash.reasons.${m.reason}`)}
                      {m.note ? ` — ${m.note}` : ''}
                      {m.edited && (
                        <span className={own.reversed}>
                          {' '}
                          {[
                            m.edited.by
                              ? t('adminCash.edit.byName', { name: m.edited.by })
                              : t('adminCash.edit.edited'),
                            t('adminCash.edit.was', { amount: money.format(m.edited.was) }),
                          ].join(' · ')}
                        </span>
                      )}
                      {m.reversed && (
                        <span className={own.reversed}>
                          {' '}
                          {m.reversed.by
                            ? t('adminCash.print.reversedNote', {
                                name: m.reversed.by,
                                note: m.reversed.note,
                              })
                            : t('adminCash.print.reversedNoName', { note: m.reversed.note })}
                        </span>
                      )}
                    </td>
                    <td>{m.by ?? ''}</td>
                    <td className={cx(print.num, m.reversed && own.struck)}>
                      {money.format(m.kind === 'in' ? m.amount : -m.amount)}
                    </td>
                  </>
                ),
              })),
              ...(s.orderCash ?? []).map((o) => ({
                key: o.id,
                at: o.at,
                row: (
                  <>
                    <td>
                      {o.table !== undefined
                        ? t('adminCash.movements.orderTable', { order: o.order, table: o.table })
                        : t('adminCash.movements.orderMode', {
                            order: o.order,
                            mode: t(`modes.${o.mode}`),
                          })}
                      {' — '}
                      {t(
                        o.kind === 'refund'
                          ? 'adminCash.movements.refund'
                          : 'adminCash.movements.payment',
                      )}
                    </td>
                    <td>{o.by ?? ''}</td>
                    <td className={print.num}>
                      {money.format(o.kind === 'refund' ? -o.amount : o.amount)}
                    </td>
                  </>
                ),
              })),
            ]
              .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
              .map((e) => (
                <tr key={e.key}>
                  <td>{clock.time(e.at)}</td>
                  {e.row}
                </tr>
              ))}
          </tbody>
        </table>
      )}

      {Boolean(s.openingCount?.length || s.closingCount?.length) && (
        <>
          <h2 className={print.section}>{t('adminCash.session.counts')}</h2>
          <div className={own.counts}>
            {s.openingCount && s.openingCount.length > 0 && (
              <CountTable title={t('adminCash.session.openingCount')} count={s.openingCount} />
            )}
            {s.closingCount && s.closingCount.length > 0 && (
              <CountTable title={t('adminCash.session.closingCount')} count={s.closingCount} />
            )}
          </div>
        </>
      )}

      <div className={own.signatures}>
        <p>{t('adminCash.print.cashierSign')}</p>
        <p>{t('adminCash.print.managerSign')}</p>
      </div>
    </article>
  );
}

/** History for the dates picked: the figures, the days, the drawers and the cashiers. */
function CashReportDoc({ report, period }: { report: CashReport; period: string }) {
  const t = useContent('common');
  const name = useDrawerName();
  const { branch, money, clock } = useAdminWorkspace();
  const result = useResultText();
  const checkText = useCheckText();
  const dayStatus = useDayStatusText();
  const totalShort = report.staff.reduce((sum, s) => sum + s.short, 0);
  const totalOver = report.staff.reduce((sum, s) => sum + s.over, 0);
  const toCheck = report.sessions.filter((s) => s.overLimit && !s.checked).length;

  return (
    <article className={print.report}>
      <PrintHead title={t('adminCash.print.reportTitle')} />
      <p className={print.muted}>
        {t('adminPayments.report.branch', { branch: branch.shortName, date: period })}
      </p>
      <Printed />

      <h2 className={print.section}>{t('adminCash.print.summary')}</h2>
      <dl className={print.grid}>
        {(
          [
            [t('adminCash.report.kpiShort'), money.format(totalShort)],
            [t('adminCash.report.kpiOver'), money.format(totalOver)],
            [
              t('adminCash.report.kpiDays'),
              String(report.days.filter((d) => d.difference !== 0).length),
            ],
            [t('adminCash.report.kpiReview'), String(toCheck)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <h2 className={print.section}>{t('adminCash.report.views.days')}</h2>
      {report.days.length === 0 ? (
        <p className={print.muted}>{t('adminCash.report.none')}</p>
      ) : (
        <table className={print.table}>
          <thead>
            <tr>
              <th>{t('adminCash.report.col.day')}</th>
              <th className={print.num}>{t('adminCash.report.col.drawers')}</th>
              <th className={print.num}>{t('adminCash.report.col.expected')}</th>
              <th className={print.num}>{t('adminCash.report.col.counted')}</th>
              <th>{t('adminCash.report.col.result')}</th>
              <th>{t('adminCash.report.col.status')}</th>
            </tr>
          </thead>
          <tbody>
            {report.days.map((d) => (
              <tr key={d.day}>
                <td>{clock.day(d.day)}</td>
                <td className={print.num}>{d.sessions}</td>
                <td className={print.num}>{money.format(d.expected)}</td>
                <td className={print.num}>{money.format(d.counted)}</td>
                <td>{result(d.difference)}</td>
                <td>{dayStatus(d)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {report.sessions.length > 0 && (
        <>
          <h2 className={print.section}>{t('adminCash.report.views.drawers')}</h2>
          <table className={print.table}>
            <thead>
              <tr>
                <th>{t('adminCash.report.col.day')}</th>
                <th>{t('adminCash.report.col.time')}</th>
                <th>{t('adminCash.report.col.closedBy')}</th>
                <th className={print.num}>{t('adminCash.report.col.counted')}</th>
                <th>{t('adminCash.report.col.result')}</th>
                <th>{t('adminCash.report.col.status')}</th>
                <th className={print.num}>{t('adminCash.report.col.ref')}</th>
              </tr>
            </thead>
            <tbody>
              {report.sessions.map((s) => (
                <tr key={s.id}>
                  <td>{name.date(s)}</td>
                  <td>{name.hours(s)}</td>
                  <td>{s.closedBy ?? ''}</td>
                  <td className={print.num}>{money.format(s.counted ?? 0)}</td>
                  <td>{result(s.difference ?? 0)}</td>
                  <td>{checkText(s)}</td>
                  <td className={print.num}>{s.number}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {report.staff.length > 0 && (
        <>
          <h2 className={print.section}>{t('adminCash.print.cashiers')}</h2>
          <table className={print.table}>
            <thead>
              <tr>
                <th>{t('adminCash.report.name')}</th>
                <th className={print.num}>{t('adminCash.report.col.drawers')}</th>
                <th className={print.num}>{t('adminCash.report.short')}</th>
                <th className={print.num}>{t('adminCash.report.over')}</th>
                <th className={print.num}>{t('adminCash.print.net')}</th>
              </tr>
            </thead>
            <tbody>
              {report.staff.map((s) => (
                <tr key={s.name}>
                  <td>{s.name}</td>
                  <td className={print.num}>{s.sessions}</td>
                  <td className={print.num}>{money.format(s.short)}</td>
                  <td className={print.num}>{money.format(s.over)}</td>
                  <td className={print.num}>{money.format(s.over - s.short)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </article>
  );
}

/** The dates in words: "3 Nov – 2 Dec 2026", or one day. */
function usePeriod() {
  const { clock } = useAdminWorkspace();
  return (report: Pick<CashReport, 'from' | 'to'>) =>
    report.from === report.to
      ? clock.day(report.from)
      : `${clock.day(report.from)} – ${clock.day(report.to)}`;
}

/**
 * Printing the cash register: `session(s)` prints a drawer's close report, `report(r)` History
 * for its dates. Render `sheet` once on the page (the printed sheet goes there).
 */
export function useCashPrint() {
  const t = useContent('common');
  const printer = usePaymentPrint();
  const { filePrefix, clock } = useAdminWorkspace();
  const period = usePeriod();
  return {
    session: (s: CashSession) =>
      printer.other(
        <CashSessionDoc session={s} />,
        t('adminCash.print.sessionFile', {
          branch: filePrefix,
          day: clock.dayKey(s.openedAt),
          number: s.number,
        }),
      ),
    report: (r: CashReport) =>
      printer.other(
        <CashReportDoc report={r} period={period(r)} />,
        t('adminCash.print.reportFile', { branch: filePrefix, from: r.from, to: r.to }),
      ),
    sheet: printer.sheet,
  };
}

/**
 * History as an Excel workbook: Summary, Days, Drawers and Cashiers, for the report's dates
 * (amounts as numbers, so they add up in a spreadsheet).
 */
export function useCashExport() {
  const t = useContent('common');
  const { clock, filePrefix } = useAdminWorkspace();
  const result = useResultText();
  const checkText = useCheckText();
  const dayStatus = useDayStatusText();
  return (report: CashReport) => {
    const totalShort = report.staff.reduce((sum, s) => sum + s.short, 0);
    const totalOver = report.staff.reduce((sum, s) => sum + s.over, 0);
    const summary: Cell[][] = [
      [t('adminCash.report.from'), fileDay(clock, report.from)],
      [t('adminCash.report.to'), fileDay(clock, report.to)],
      [t('adminCash.report.kpiShort'), totalShort],
      [t('adminCash.report.kpiOver'), totalOver],
      [t('adminCash.report.kpiDays'), report.days.filter((d) => d.difference !== 0).length],
      [
        t('adminCash.report.kpiReview'),
        report.sessions.filter((s) => s.overLimit && !s.checked).length,
      ],
    ];
    const workbook = toXlsxBook([
      {
        name: t('adminCash.print.summary'),
        columns: [t('adminCash.print.item'), t('adminCash.print.value')],
        rows: summary,
      },
      {
        name: t('adminCash.report.views.days'),
        columns: [
          t('adminCash.report.col.day'),
          t('adminCash.report.col.drawers'),
          t('adminCash.report.col.expected'),
          t('adminCash.report.col.counted'),
          t('adminCash.close.difference'),
          t('adminCash.report.col.result'),
          t('adminCash.report.col.status'),
        ],
        rows: report.days.map((d) => [
          fileDay(clock, d.day),
          d.sessions,
          d.expected,
          d.counted,
          d.difference,
          result(d.difference),
          dayStatus(d),
        ]),
      },
      {
        name: t('adminCash.report.views.drawers'),
        columns: [
          t('adminCash.report.col.ref'),
          t('adminCash.session.opened'),
          t('adminCash.print.openedBy'),
          t('adminCash.session.closed'),
          t('adminCash.report.col.closedBy'),
          t('adminCash.current.float'),
          t('adminCash.report.col.expected'),
          t('adminCash.report.col.counted'),
          t('adminCash.close.difference'),
          t('adminCash.report.col.status'),
        ],
        rows: report.sessions.map((s) => [
          s.number,
          clock.dateTime(s.openedAt),
          s.openedBy ?? '',
          s.closedAt ? clock.dateTime(s.closedAt) : '',
          s.closedBy ?? '',
          s.float,
          s.expected ?? '',
          s.counted ?? '',
          s.difference ?? '',
          checkText(s),
        ]),
      },
      {
        name: t('adminCash.print.cashiers'),
        columns: [
          t('adminCash.report.name'),
          t('adminCash.report.col.drawers'),
          t('adminCash.report.short'),
          t('adminCash.report.over'),
          t('adminCash.print.net'),
        ],
        rows: report.staff.map((s) => [s.name, s.sessions, s.short, s.over, s.over - s.short]),
      },
    ]);
    downloadXlsx(
      workbook,
      t('adminCash.print.exportFile', { branch: filePrefix, from: report.from, to: report.to }),
    );
  };
}
