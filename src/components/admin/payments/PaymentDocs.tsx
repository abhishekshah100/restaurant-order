'use client';

import { createContext, useContext } from 'react';
import { useContent } from '@/api/hooks';
import { useAdminName } from '@/hooks/useAdminSession';
import { dueOn } from '@/lib/adminOrders';
import type { PaymentHistoryResponse } from '@/api/contracts';
import { ledgerOf, type DueGroup, type LedgerLine } from '@/lib/adminPayments';
import { brandName } from '@/lib/branchParts';
import { paidAmount } from '@/lib/lifecycle';
import { isFinished, orderBill } from '@/lib/orders';
import type { Order, OrderInvoice } from '@/types/order';
import { billRows } from '../../cart/PriceSummary';
import { useAdminWorkspace, type AdminWorkspace } from '../shell/AdminWorkspace';
import { usePaymentText, usePaymentWords } from './usePaymentText';
import styles from './PaymentPrint.module.css';

/** The day's money as the server sums it (each payment on the day it was taken). */
export type DayMoney = PaymentHistoryResponse['summary'];

/** The branch a bill is printed for, and how it writes money and times. */
export type PrintPlace = Pick<AdminWorkspace, 'region' | 'money' | 'clock'>;

export const PrintPlaceContext = createContext<PrintPlace | null>(null);

function usePrintPlace(): PrintPlace {
  const place = useContext(PrintPlaceContext);
  if (!place) throw new Error('A printed bill needs its branch (PrintPlaceContext)');
  return place;
}

/** What a tax invoice is called (service › region.taxInvoice). */
const INVOICE_TITLES = ['gst', 'vat', 'billOfSupply', 'bill'] as const;

/** The order's tax invoices, when every one of them has one. */
export const invoicesOf = (orders: Order[]): OrderInvoice[] | null => {
  const invoices = orders.flatMap((o) => (o.invoice ? [o.invoice] : []));
  return invoices.length > 0 && invoices.length === orders.length ? invoices : null;
};

/** A printed sheet's head: the restaurant, the branch, how to reach it, and what it is. */
export function PrintHead({ title, invoice }: { title: string; invoice?: OrderInvoice }) {
  const t = useContent('common');
  const { region } = usePrintPlace();
  // A tax invoice prints the seller as it was registered when issued.
  const brand = brandName(region.name);
  const taxId = invoice ? invoice.seller.taxId : region.tax.taxId;
  return (
    <header className={styles.head}>
      <p className={styles.brand}>{brand}</p>
      {invoice && invoice.seller.name !== brand && invoice.seller.name !== region.name && (
        <p className={styles.branch}>{invoice.seller.name}</p>
      )}
      <p className={styles.branch}>{region.shortName}</p>
      {region.address && <p className={styles.address}>{region.address}</p>}
      {(region.phone || taxId) && (
        <p className={styles.contact}>
          {region.phone && <span>{t('adminPayments.receipt.phone', { phone: region.phone })}</span>}
          {taxId && (
            <span>
              {t('adminPayments.receipt.taxId', {
                label: t(`adminPayments.receipt.taxIdLabels.${region.tax.taxIdKey}`),
                id: taxId,
              })}
            </span>
          )}
        </p>
      )}
      {invoice && (invoice.seller.sacCode || invoice.seller.fssai) && (
        <p className={styles.contact}>
          {invoice.seller.sacCode && (
            <span>{t('adminPayments.receipt.sac', { code: invoice.seller.sacCode })}</span>
          )}
          {invoice.seller.fssai && (
            <span>{t('adminPayments.receipt.fssai', { number: invoice.seller.fssai })}</span>
          )}
        </p>
      )}
      <h1 className={styles.title}>{title}</h1>
    </header>
  );
}

/** What a printed bill is called: a receipt once paid; in India without GST a "Bill of supply". */
function useBillTitle(due: number): string {
  const t = useContent('common');
  const { region } = usePrintPlace();
  if (due <= 0) return t('adminPayments.receipt.receiptTitle');
  return region.tax.invoiceKey === 'billOfSupply'
    ? t('adminPayments.receipt.titleNoTax')
    : t('adminPayments.receipt.title');
}

/**
 * A bill for one order or a table: who and where, each order's items and every charge on it
 * (service charge, taxes, round off, as the guest's bill lists them), the total, what was paid
 * and what's due, and the payments taken.
 */
export function BillDoc({ orders, copy }: { orders: Order[]; copy?: number }) {
  const t = useContent('common');
  const cart = useContent('cart');
  const service = useContent('service');
  const { clock, region, money } = usePrintPlace();
  const { amount, methodName, where } = usePaymentWords(money);
  const due = orders.reduce((s, o) => s + dueOn(o), 0);
  const total = orders.reduce((s, o) => s + o.total, 0);
  const payments = orders.flatMap((o) => ledgerOf(o).map((e) => ({ ...e, order: o })));
  // Left off the bill settles it but was never paid.
  const left = payments.reduce((s, e) => s + (e.waived ?? 0), 0);
  const paid = orders.reduce((s, o) => s + paidAmount(o), 0) - left;
  const refunded = payments.filter((e) => e.kind === 'refund').reduce((s, e) => s + e.amount, 0);
  const billTitle = useBillTitle(due);
  // Paid in full on the server: its tax invoice ("GST invoice", "VAT invoice", "Bill of supply").
  const invoices = invoicesOf(orders);
  const invoice = invoices?.[0];
  const titleKey = INVOICE_TITLES.find((k) => k === invoice?.titleKey);
  const title = titleKey ? service(`region.taxInvoice.${titleKey}`) : billTitle;
  const creditNotes = invoices?.flatMap((i) => i.creditNotes ?? []) ?? [];
  const buyer = invoice?.buyer.business ? invoice.buyer : undefined;
  const first = orders[0]!;
  const guests = [...new Set(orders.map((o) => o.customerName))].join(', ');
  const now = new Date();

  return (
    <article className={styles.bill}>
      <PrintHead title={title} invoice={invoice} />
      {copy !== undefined && copy > 0 && (
        <p className={styles.thanks}>{t('adminPayments.receipt.copy', { n: copy })}</p>
      )}
      {due > 0 && <p className={styles.printed}>{t('adminPayments.receipt.proforma')}</p>}

      <dl className={styles.meta}>
        {invoices && (
          <div>
            <dt>{t('adminPayments.receipt.invoiceNo')}</dt>
            <dd>{invoices.map((i) => i.number).join(', ')}</dd>
          </div>
        )}
        <div>
          <dt>{t('adminPayments.receipt.billNo')}</dt>
          <dd>{orders.map((o) => o.id).join(', ')}</dd>
        </div>
        {/* Called out when it's ready: the customer waits at the counter with this. */}
        {first.counter && first.token !== undefined && !isFinished(first) && (
          <div>
            <dt>{t('adminPayments.receipt.token')}</dt>
            <dd className={styles.token}>{first.token}</dd>
          </div>
        )}
        <div>
          <dt>{t('adminPayments.receipt.date')}</dt>
          <dd>
            {t('adminPayments.receipt.when', {
              date: clock.date(first.placedAt),
              time: clock.time(first.placedAt),
            })}
          </dd>
        </div>
        {invoice?.date.bs && (
          <div>
            <dt>{t('adminPayments.receipt.dateBs')}</dt>
            <dd>{invoice.date.bs}</dd>
          </div>
        )}
        <div>
          <dt>{t('adminPayments.receipt.servedAt')}</dt>
          <dd>{where(first)}</dd>
        </div>
        {invoice?.placeOfSupply && (
          <div>
            <dt>{t('adminPayments.receipt.placeOfSupply')}</dt>
            <dd>{t('adminPayments.receipt.placeOfSupplyValue', invoice.placeOfSupply)}</dd>
          </div>
        )}
        {buyer ? (
          <div>
            <dt>{t('adminPayments.receipt.billTo')}</dt>
            <dd>
              {buyer.name}
              {buyer.taxId &&
                ` · ${t('adminPayments.receipt.taxId', {
                  label: t(`adminPayments.receipt.taxIdLabels.${region.tax.taxIdKey}`),
                  id: buyer.taxId,
                })}`}
              {buyer.address && ` · ${buyer.address}`}
            </dd>
          </div>
        ) : (
          <div>
            <dt>{t('adminPayments.receipt.guestLabel')}</dt>
            <dd>{guests}</dd>
          </div>
        )}
        {creditNotes.length > 0 && (
          <div>
            <dt>{t('adminPayments.receipt.creditNotes')}</dt>
            <dd>
              {creditNotes
                .map((n) =>
                  t('adminPayments.receipt.creditNote', {
                    number: n.number,
                    amount: amount(-n.total),
                  }),
                )
                .join(', ')}
            </dd>
          </div>
        )}
      </dl>

      {orders.map((order) => {
        const charges = billRows(orderBill(order, region), { t: cart, money, tax: region.tax });
        return (
          <section key={order.id} className={styles.order}>
            {orders.length > 1 && (
              <p className={styles.orderHead}>
                <strong>{t('adminPayments.receipt.order', { order: order.id })}</strong>
                <span>{clock.dateTime(order.placedAt)}</span>
              </p>
            )}
            <table className={styles.items}>
              <thead>
                <tr>
                  <th>{t('adminPayments.receipt.item')}</th>
                  <th className={styles.qty}>{t('adminPayments.receipt.qty')}</th>
                  <th className={styles.num}>{t('adminPayments.receipt.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {/* Only what's charged: what the kitchen couldn't make is off the bill. */}
                {order.items
                  .filter((item) => item.quantity > 0)
                  .map((item, index) => (
                    <tr key={`${item.dishSlug}-${index}`}>
                      <td>
                        <span className={styles.itemName}>{item.name}</span>
                        {item.variant && <span className={styles.variant}>{item.variant}</span>}
                      </td>
                      <td className={styles.qty}>{item.quantity}</td>
                      <td className={styles.num}>{amount(item.unitPrice * item.quantity)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <dl className={styles.sums}>
              {charges.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              {orders.length > 1 && (
                <div className={styles.subtotal}>
                  <dt>{t('adminPayments.receipt.orderTotal')}</dt>
                  <dd>{amount(order.total)}</dd>
                </div>
              )}
            </dl>
          </section>
        );
      })}

      <div className={styles.grand}>
        <span>{t('adminPayments.receipt.total')}</span>
        <strong>{amount(total)}</strong>
      </div>

      {(paid > 0 || left > 0 || refunded > 0) && (
        <dl className={styles.sums}>
          {paid > 0 && (
            <div>
              <dt>{t('adminPayments.receipt.paid')}</dt>
              <dd>{amount(paid)}</dd>
            </div>
          )}
          {left > 0 && (
            <div>
              <dt>{t('adminPayments.receipt.left')}</dt>
              <dd>{amount(-left)}</dd>
            </div>
          )}
          {refunded > 0 && (
            <div>
              <dt>{t('adminPayments.receipt.refunded')}</dt>
              <dd>{amount(-refunded)}</dd>
            </div>
          )}
          <div className={styles.due}>
            <dt>{t('adminPayments.receipt.due')}</dt>
            <dd>{amount(due)}</dd>
          </div>
        </dl>
      )}

      {payments.length > 0 && (
        <section className={styles.payments}>
          <p className={styles.label}>{t('adminPayments.receipt.payments')}</p>
          <table className={styles.items}>
            <tbody>
              {payments.map((e) => (
                <tr key={e.id}>
                  <td>
                    {methodName(e.method)}
                    <span className={styles.variant}>
                      {clock.dateTime(e.at)}
                      {e.transactionRef && ` · ${e.transactionRef}`}
                      {e.waived && e.waiveReason
                        ? ` · ${t('adminPayments.entry.left', {
                            amount: amount(e.waived),
                            reason: t(`adminPayments.entry.waiveReasons.${e.waiveReason}`),
                          })}`
                        : ''}
                    </span>
                  </td>
                  <td className={styles.num}>
                    {amount(e.kind === 'refund' ? -e.amount : e.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className={styles.foot}>
        <p className={styles.thanks}>{t('adminPayments.receipt.thanks')}</p>
        <p className={styles.printed}>
          {t('adminPayments.receipt.printed', { time: clock.dateTime(now) })}
        </p>
      </footer>
    </article>
  );
}

/** The day report: the day's money, by method, every payment and refund, and what's still due. */
export function ReportDoc({
  money: day,
  lines,
  due,
  period,
}: {
  money: DayMoney;
  lines: LedgerLine[];
  due: DueGroup[];
  period: string;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const { amount, methodName, lineMethod, where } = usePaymentText();
  const name = useAdminName();
  // Oldest first, as the day went.
  const entries = [...lines].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const toCollect = due.reduce((total, g) => total + g.due, 0);
  const now = new Date();
  const col = (key: Parameters<typeof t>[0]) => t(key);

  return (
    <article className={styles.report}>
      <PrintHead title={t('adminPayments.report.title')} />
      <p className={styles.muted}>
        {t('adminPayments.report.branch', { branch: branch.shortName, date: period })}
      </p>
      <p className={styles.muted}>
        {t('adminPayments.report.printed', { time: clock.dateTime(now), name: name ?? '' })}
      </p>

      <h2 className={styles.section}>{t('adminPayments.report.summary')}</h2>
      <dl className={styles.grid}>
        {(
          [
            [t('adminPayments.today.net'), amount(day.net)],
            [t('adminPayments.today.online'), amount(day.online)],
            [t('adminPayments.today.inPerson'), amount(day.inPerson)],
            [t('adminPayments.today.refunds'), amount(day.refunds)],
            [t('adminPayments.today.tips'), amount(day.tips)],
            [t('adminPayments.today.left'), amount(day.waived)],
            [t('adminPayments.today.toCollect'), amount(toCollect)],
            [t('adminPayments.methods.drawer'), amount(day.cashTaken)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <h2 className={styles.section}>{t('adminPayments.report.byMethod')}</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{col('adminPayments.report.columns.method')}</th>
            <th className={styles.num}>{col('adminPayments.report.columns.count')}</th>
            <th className={styles.num}>{col('adminPayments.report.columns.amount')}</th>
            <th className={styles.num}>{col('adminPayments.report.columns.refunds')}</th>
            <th className={styles.num}>{col('adminPayments.report.columns.tip')}</th>
          </tr>
        </thead>
        <tbody>
          {day.byMethod.map((m) => (
            <tr key={m.method}>
              <td>{methodName(m.method)}</td>
              <td className={styles.num}>{m.count}</td>
              <td className={styles.num}>{amount(m.amount)}</td>
              <td className={styles.num}>{amount(m.refunds)}</td>
              <td className={styles.num}>{amount(m.tips)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className={styles.section}>{t('adminPayments.report.transactions')}</h2>
      {entries.length > 0 ? (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{col('adminPayments.report.columns.time')}</th>
              <th>{col('adminPayments.report.columns.order')}</th>
              <th>{col('adminPayments.report.columns.where')}</th>
              <th>{col('adminPayments.report.columns.method')}</th>
              <th>{col('adminPayments.report.columns.by')}</th>
              <th className={styles.num}>{col('adminPayments.report.columns.amount')}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td>{clock.dateTime(e.at)}</td>
                <td>{t('adminPayments.orderId', { order: e.order.id })}</td>
                <td>{where(e.order)}</td>
                <td>
                  {lineMethod(e)}
                  {e.kind === 'refund' &&
                    ` · ${t('adminPayments.entry.refund')}${e.reason ? ` (${t(`adminPayments.entry.reasons.${e.reason}`)})` : ''}`}
                </td>
                <td>{e.by ?? ''}</td>
                <td className={styles.num}>
                  {amount(e.kind === 'refund' ? -e.amount : e.amount)}
                  {e.tip ? ` +${amount(e.tip)}` : ''}
                  {e.waived ? ` (${t('adminPayments.receipt.left')} ${amount(e.waived)})` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={styles.muted}>{t('adminPayments.report.none')}</p>
      )}

      <h2 className={styles.section}>{t('adminPayments.report.outstanding')}</h2>
      {due.length > 0 ? (
        <table className={styles.table}>
          <tbody>
            {due.map((g) => (
              <tr key={g.key}>
                <td>
                  {g.kind === 'table'
                    ? t('adminPayments.due.table', { table: g.table })
                    : t('adminPayments.collect.orderLine', {
                        order: g.order.id,
                        name: g.order.customerName,
                      })}
                </td>
                <td>
                  {(g.kind === 'table' ? g.orders : [g.order])
                    .map((o) => t('adminPayments.orderId', { order: o.id }))
                    .join(', ')}
                </td>
                <td className={styles.num}>{amount(g.due)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={styles.muted}>{t('adminPayments.report.none')}</p>
      )}
    </article>
  );
}
