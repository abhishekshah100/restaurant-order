import type { AuditEvent } from '@/api/contracts';
import { words, type AuditText, type AuditWords } from './auditWords';
import { settingsChanges } from './settingsChanges';

/** Settings, legal texts, proof photos, staff, roles and sign-ins in words; undefined for another area's entry. */
export function describeTeam(event: AuditEvent, w: AuditWords): AuditText | undefined {
  const { t, settingsWords, d, str, join, reason, say } = w;
  switch (event.action) {
    case 'settings.changed': {
      // Each field that changed, before → after, in words (what every bill prints or charges).
      const sections = Array.isArray(d.sections) ? (d.sections as string[]) : [];
      const changes = settingsChanges(
        (d.before ?? {}) as Record<string, unknown>,
        (d.after ?? {}) as Record<string, unknown>,
        settingsWords,
      );
      return {
        title: say('settings_changed', {
          sections: sections.map((s) => settingsWords.section(s) ?? words(s)).join(', '),
        }),
        ...(changes.length > 0 ? { changes } : {}),
      };
    }
    case 'legal.changed':
      // The restaurant's own privacy notice or terms (Settings › Restaurant info).
      return {
        title: say(d.own === false ? 'legal_reset' : 'legal_changed', {
          doc: t(`legal.${d.doc === 'terms' ? 'terms' : 'privacy'}`),
        }),
      };
    case 'proofs.deleted':
      // The day's photos past the time they're kept (Settings › Proof photos), by the system.
      return {
        title: t.plural('adminAudit.proofsDeleted', Number(d.count ?? 0), {
          days: Number(d.days ?? 90),
        }),
      };
    case 'staff.added':
    case 'staff.removed':
    case 'staff.restored':
      return {
        title: say(event.action.replace('.', '_'), { name: str('name'), role: str('role') }),
        reason,
      };
    case 'staff.changed':
      return {
        title: say('staff_changed', {
          name: str('name'),
          changes: Object.keys(d)
            .filter((k) => k !== 'name')
            .map(words)
            .join(', '),
        }),
        reason,
      };
    case 'staff.passwordReset':
      return { title: say('staff_passwordReset', { name: str('name') }) };
    case 'role.created':
    case 'role.removed':
      return { title: say(event.action.replace('.', '_'), { name: str('name') }) };
    case 'role.changed': {
      const list = (key: string) =>
        Array.isArray(d[key]) && (d[key] as string[]).length > 0
          ? (d[key] as string[]).join(', ')
          : t('adminAudit.details.none');
      const limit = d.discountLimit as { before?: number; after?: number } | undefined;
      return {
        title: say('role_changed', { name: str('name') }),
        detail: join(
          t('adminAudit.details.permissions', { added: list('added'), removed: list('removed') }),
          limit &&
            t('adminAudit.details.limit', { before: limit.before ?? 0, after: limit.after ?? 0 }),
        ),
      };
    }
    case 'session.signedIn':
    case 'session.signedOut':
    case 'session.pinSet':
    case 'session.pinRemoved':
    case 'session.pinBlocked':
      return { title: say(event.action.replace('.', '_')) };
    default:
      return undefined;
  }
}
