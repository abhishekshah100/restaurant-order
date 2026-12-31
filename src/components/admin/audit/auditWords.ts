import type { AuditEvent } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { usePaymentText } from '../payments/usePaymentText';
import { usePromoText, type PromoRulesView } from '../settings/offers/usePromoText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { SettingChange } from './settingsChanges';

export interface AuditText {
  /** What happened, in a sentence ("Refunded ₹100 on #BLR-001"). */
  title: string;
  /** The particulars ("Bill ₹1,200 → ₹1,080 · ₹100 refunded"), when there are any. */
  detail?: string;
  /** The reason in words ("Kitchen issue"), when one was given. */
  reason?: string;
  /** Settings: each field changed, before → after. */
  changes?: SettingChange[];
  /** The order whose bill the entry is about (View bill), when there's one. */
  order?: string;
}

/** "kitchenIssue" → "Kitchen issue": a recorded code in words. */
export const words = (code: string) => {
  const spaced = code.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** The words, amounts and dates every entry is told with. */
export function useAuditTools() {
  const t = useContent('common');
  const { money, clock } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const promoText = usePromoText();
  const settingsWords = {
    section: (key: string) => known('adminAudit.settings.sections', key),
    field: (key: string) => known('adminAudit.settings.fields', key),
    day: (key: string) => known('adminSettings.hours.days', key),
    method: methodName,
    money: (n: number) => money.format(n),
    minutes: (count: number) => t('adminAudit.settings.minutes', { count }),
    km: (count: number) => t('adminAudit.settings.km', { count }),
    on: t('adminAudit.settings.on'),
    off: t('adminAudit.settings.off'),
    empty: t('adminAudit.settings.empty'),
    closed: t('adminAudit.settings.closed'),
    added: t('adminAudit.settings.added'),
    removed: t('adminAudit.settings.removed'),
    changed: t('adminAudit.settings.changed'),
    oldPhoto: t('adminAudit.settings.oldPhoto'),
    newPhoto: t('adminAudit.settings.newPhoto'),
  };
  /** A word from a content group by key, or undefined when the group has none for it. */
  function known(group: string, key: string): string | undefined {
    const said: unknown = t.get(`${group}.${key}` as Parameters<typeof t.get>[0]);
    return typeof said === 'string' ? said : undefined;
  }
  /** A promo code's rules, each in words (Settings › Offers › Promo codes). */
  function promoRules(rules: PromoRulesView) {
    const word = (key: 'on' | 'paused' | 'shown' | 'hidden' | 'noLimit' | 'noDates') =>
      t(`adminAudit.details.promo.${key}`);
    return {
      active: word(rules.active === false ? 'paused' : 'on'),
      listed: word(rules.listed === false ? 'hidden' : 'shown'),
      discount: promoText.discount(rules),
      minOrder: promoText.minOrder(rules),
      modes: promoText.modes(rules),
      dates: promoText.dates(rules) ?? word('noDates'),
      perGuestLimit: String(rules.perGuestLimit ?? word('noLimit')),
      totalLimit: String(rules.totalLimit ?? word('noLimit')),
      description: rules.description ?? t('adminAudit.settings.empty'),
    };
  }
  return { t, money, clock, methodName, promoText, settingsWords, known, promoRules };
}

/** One entry's particulars, ready to be put in words. */
export function auditWords(event: AuditEvent, tools: ReturnType<typeof useAuditTools>) {
  const { t, money } = tools;
  const d = event.details ?? {};
  const num = (key: string) => (typeof d[key] === 'number' ? (d[key] as number) : undefined);
  const str = (key: string) => (typeof d[key] === 'string' ? (d[key] as string) : '');
  const cash = (key: string) => {
    const n = num(key);
    return n === undefined ? '–' : money.format(n);
  };
  /** With its paisa when it has some (expenses, supplier payments). */
  const exact = (key: string) => money.formatExact(num(key) ?? 0);
  const target = event.target?.id ?? '';
  const join = (...parts: (string | false | undefined)[]) =>
    parts.filter((p): p is string => Boolean(p)).join(' · ') || undefined;
  /** "Bill ₹1,200 → ₹1,080", when the entry recorded both. */
  const bill =
    num('previousTotal') !== undefined && num('total') !== undefined
      ? t('adminAudit.details.bill', { before: cash('previousTotal'), after: cash('total') })
      : undefined;
  const refunded =
    (num('refunded') ?? 0) > 0
      ? t('adminAudit.details.refunded', { amount: cash('refunded') })
      : undefined;
  const reason = event.reason ? words(event.reason) : undefined;
  const say = (key: string, vars: Record<string, string | number> = {}) =>
    t(`adminAudit.actions.${key}` as Parameters<typeof t>[0], vars);
  return {
    ...tools,
    d,
    num,
    str,
    cash,
    exact,
    target,
    /** The order the entry is about (orders' own entries). */
    order: target,
    join,
    bill,
    refunded,
    reason,
    say,
  };
}
export type AuditWords = ReturnType<typeof auditWords>;
