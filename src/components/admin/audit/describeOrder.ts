import type { AuditEvent } from '@/api/contracts';
import { words, type AuditText, type AuditWords } from './auditWords';

/** Orders, bills, tables and invoices in words; undefined for another area's entry. */
export function describeOrder(event: AuditEvent, w: AuditWords): AuditText | undefined {
  const {
    t,
    money,
    methodName,
    known,
    d,
    num,
    str,
    cash,
    target,
    join,
    bill,
    refunded,
    reason,
    say,
    order,
  } = w;
  switch (event.action) {
    case 'order.cancelled':
      return {
        title: say('order_cancelled', { order }),
        detail: join(t('adminAudit.details.total', { amount: cash('total') }), refunded),
        reason,
      };
    case 'order.roundCancelled':
    case 'order.roundChanged': {
      // Discounts on its dishes that the change took off: "Dal Makhani ₹150".
      const off = Array.isArray(event.details?.discountsOff)
        ? (event.details.discountsOff as { item: string; amount: number }[])
            .map((d) => `${d.item} ${money.formatExact(d.amount)}`)
            .join(', ')
        : '';
      return {
        title: say(event.action.replace('.', '_'), { round: num('round') ?? '', order }),
        detail: join(bill, refunded, off && t('adminAudit.details.discountsOff', { items: off })),
        reason,
      };
    }
    case 'order.itemUnavailable':
      return {
        title: say('order_itemUnavailable', {
          quantity: num('quantity') ?? '',
          item: str('item'),
          order,
        }),
        detail: join(bill, refunded),
        reason,
      };
    case 'order.refunded':
      return {
        title: say('order_refunded', { amount: cash('amount'), order }),
        detail: join(str('method') && words(str('method')), str('note')),
        reason,
      };
    case 'order.refundReceived':
      return { title: say('order_refundReceived', { order }), detail: join(str('transaction')) };
    case 'order.discountGiven':
      return {
        title: say('order_discountGiven', { amount: cash('amount'), order }),
        detail: join(
          str('item') && t('adminAudit.details.on', { item: str('item') }),
          num('percent') !== undefined && `${num('percent')}%`,
          bill,
          str('note'),
        ),
        reason,
      };
    case 'order.discountRemoved':
      return {
        title: say('order_discountRemoved', { amount: cash('amount'), order }),
        detail: join(str('given') && t('adminAudit.details.givenBy', { name: str('given') }), bill),
        reason,
      };
    case 'bill.waived':
      return {
        title: say('bill_waived', { waived: cash('waived'), order }),
        detail: join(
          num('due') !== undefined && t('adminAudit.details.total', { amount: cash('due') }),
        ),
        reason,
      };
    case 'order.paymentFixed':
      return {
        title: say('order_paymentFixed', { amount: cash('amount'), order }),
        detail: join(
          str('from') &&
            str('to') &&
            t('adminAudit.details.fromTo', {
              from: methodName(str('from') ?? ''),
              to: methodName(str('to') ?? ''),
            }),
          str('transaction'),
        ),
      };
    case 'table.freed':
      return { title: say('table_freed', { table: target }) };
    case 'table.qrShown':
      return { title: say('table_qrShown', { table: target }) };
    case 'table.qrRenewed':
      return {
        title:
          event.target?.id === 'all'
            ? say('table_qrRenewedAll', {})
            : say('table_qrRenewed', { table: target }),
      };
    case 'table.moved': {
      const why = event.reason && known('adminTables.detail.move.reasons', event.reason);
      return {
        title: say('table_moved', { table: target, to: num('to') ?? '' }),
        detail: join(
          str('note') && t('adminAudit.details.moveNote', { note: str('note') }),
          Array.isArray(d.orders) &&
            (d.orders as string[]).length > 0 &&
            t('adminAudit.details.movedOrders', {
              orders: (d.orders as string[]).map((o) => `#${o}`).join(', '),
            }),
        ),
        reason: why || reason,
      };
    }
    case 'invoice.issued':
      return {
        title: say('invoice_issued', { number: target, order: str('order') }),
        detail: join(t('adminAudit.details.total', { amount: cash('total') }), str('buyer')),
      };
    case 'invoice.creditNoteIssued':
      return {
        title: say('invoice_creditNoteIssued', { number: target, invoice: str('invoice') }),
        detail: join(t('adminAudit.details.total', { amount: cash('total') })),
        reason,
      };
    case 'invoice.printed':
      return {
        title:
          (num('copy') ?? 0) > 0
            ? say('invoice_printedCopy', { copy: num('copy') ?? 0, number: target })
            : say('invoice_printed', { number: target }),
        detail: join(str('channel') && words(str('channel'))),
      };
    case 'order.buyerSet':
      return {
        title: say('order_buyerSet', { name: str('name'), order }),
        detail: join(str('taxId')),
      };
    case 'order.buyerCleared':
      return { title: say('order_buyerCleared', { order }) };
    default:
      return undefined;
  }
}
