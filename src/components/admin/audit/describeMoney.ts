import type { AuditEvent } from '@/api/contracts';
import type { AuditText, AuditWords } from './auditWords';

/** The cash register, expenses and suppliers in words; undefined for another area's entry. */
export function describeMoney(event: AuditEvent, w: AuditWords): AuditText | undefined {
  const { t, money, clock, d, num, str, cash, exact, target, join, reason, say } = w;
  switch (event.action) {
    case 'cash.opened':
      return { title: say('cash_opened', { float: cash('float') }) };
    case 'cash.moved':
      return {
        title: say(str('kind') === 'out' ? 'cash_movedOut' : 'cash_movedIn', {
          amount: cash('amount'),
        }),
        detail: join(str('note')),
        reason,
      };
    case 'cash.reversed':
      return {
        title: say(str('kind') === 'out' ? 'cash_reversedOut' : 'cash_reversedIn', {
          amount: cash('amount'),
        }),
        detail: join(str('note')),
        reason,
      };
    case 'cash.edited':
      return {
        title: say(str('kind') === 'out' ? 'cash_editedOut' : 'cash_editedIn', {
          amount: cash('amount'),
          was: cash('was'),
        }),
        detail: join(str('note')),
        reason,
      };
    case 'cash.floatEdited':
      return {
        title: say('cash_floatEdited', { float: cash('float'), was: cash('was') }),
        detail: join(str('note')),
      };
    case 'cash.closed':
      return {
        title: say('cash_closed'),
        detail: t('adminAudit.details.counted', {
          expected: cash('expected'),
          counted: cash('counted'),
          difference: cash('difference'),
        }),
        reason,
      };
    case 'cash.countDiffered':
      return {
        title: say('cash_countDiffered'),
        detail: t('adminAudit.details.counted', {
          expected: cash('expected'),
          counted: cash('counted'),
          difference: cash('difference'),
        }),
      };
    case 'cash.checked':
      return { title: say('cash_checked'), reason };
    case 'cash.signedOff':
      return { title: say('cash_signedOff', { day: target }), reason };
    case 'cash.limitChanged':
      return {
        title: say('cash_limitChanged', { before: cash('before'), after: cash('after') }),
      };
    case 'expense.added':
    case 'expense.changed':
    case 'expense.cancelled': {
      const was = (d.was ?? {}) as { amount?: unknown };
      return {
        title: say(event.action.replace('.', '_'), {
          amount: exact('amount'),
          category: str('category'),
        }),
        detail: join(
          typeof was.amount === 'number' &&
            t('adminAudit.details.was', { before: money.formatExact(was.amount) }),
          str('day') && t('adminAudit.details.expenseDay', { day: clock.day(str('day')) }),
          str('paidTo'),
        ),
        // Typed by staff, as they wrote it.
        reason: event.reason,
      };
    }
    case 'supplier.paymentsStarted':
      return {
        title: say('supplier_paymentsStarted', { day: clock.day(str('from')) }),
        detail: str('was')
          ? t('adminAudit.details.was', { before: clock.day(str('was')) })
          : undefined,
      };
    case 'supplier.paid':
    case 'supplier.paymentCancelled':
      return {
        title: say(event.action.replace('.', '_'), {
          amount: exact('amount'),
          supplier: str('supplier'),
        }),
        detail: str('day')
          ? t('adminAudit.details.supplierDay', { day: clock.day(str('day')) })
          : undefined,
        // Typed by staff, as they wrote it.
        reason: event.reason,
      };
    case 'supplier.openingChanged':
    case 'supplier.creditChanged':
      return {
        title: say(event.action.replace('.', '_'), {
          amount: exact('amount'),
          supplier: str('supplier'),
          n: num('number') ?? '',
        }),
        detail: t('adminAudit.details.was', { before: money.formatExact(num('was') ?? 0) }),
      };
    case 'supplier.billChanged': {
      const was = (d.was ?? {}) as { total?: unknown };
      return {
        title: say('supplier_billChanged', {
          n: num('number') ?? '',
          supplier: str('supplier'),
        }),
        detail: join(
          'total' in d &&
            (num('total') === undefined
              ? t('adminAudit.details.billItems')
              : t('adminAudit.details.billTotal', { amount: exact('total') })),
          typeof was.total === 'number' &&
            t('adminAudit.details.was', { before: money.formatExact(was.total) }),
          'dueOn' in d &&
            (str('dueOn')
              ? t('adminAudit.details.billDue', { day: clock.day(str('dueOn')) })
              : t('adminAudit.details.billNoDue')),
        ),
      };
    }
    default:
      return undefined;
  }
}
