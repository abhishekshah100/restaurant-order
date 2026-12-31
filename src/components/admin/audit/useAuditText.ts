'use client';

import type { AuditEvent } from '@/api/contracts';
import { auditWords, useAuditTools, words, type AuditText } from './auditWords';
import { describeMenu } from './describeMenu';
import { describeMoney } from './describeMoney';
import { describeOrder } from './describeOrder';
import { describeTeam } from './describeTeam';

export type { AuditText };

/**
 * Each audit entry in words: a sentence for what happened, from what the action recorded
 * (amounts in the branch's money), and a line of particulars. An action this screen doesn't
 * know yet reads as its code.
 */
export function useAuditText() {
  const tools = useAuditTools();
  return (event: AuditEvent): AuditText => {
    const text = describe(event);
    const orderId =
      event.target?.type === 'order'
        ? event.target.id
        : typeof event.details?.order === 'string'
          ? event.details.order
          : undefined;
    return orderId ? { ...text, order: orderId } : text;
  };

  function describe(event: AuditEvent): AuditText {
    const w = auditWords(event, tools);
    return (
      describeOrder(event, w) ??
      describeMoney(event, w) ??
      describeMenu(event, w) ??
      describeTeam(event, w) ?? { title: words(String(event.action)), reason: w.reason }
    );
  }
}
