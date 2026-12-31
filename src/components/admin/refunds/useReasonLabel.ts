import { useContent } from '@/api/hooks';
import type { RefundsEntry } from '@/lib/refundsReport';

/** A refund's or a cancellation's reason in words (a refund's is a code, a cancellation's text). */
export function useReasonLabel() {
  const t = useContent('common');
  return (kind: RefundsEntry['kind'], reason: string) =>
    !reason
      ? t('adminRefunds.reasons.none')
      : kind === 'refund'
        ? t(`adminPayments.entry.reasons.${reason as 'complaint'}`)
        : reason;
}
