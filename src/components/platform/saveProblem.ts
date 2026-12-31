import { ApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';

/**
 * Why the server refused the save, in words: which field and what to do. The generic line only
 * when the server gave no reason.
 */
export const saveProblem = (t: ReturnType<typeof useContent<'common'>>, error: unknown): string => {
  if (!(error instanceof ApiError)) return t('platform.save.failed');
  if (error.status === 0) return t('platform.save.problems.offline');
  if (error.status === 401 || error.status === 403) return t('platform.save.problems.key');
  const field = error.body?.field;
  const reason = error.body?.reason;
  if (field === 'plan') return t('platform.save.problems.planUnknown');
  if (field === 'planFrom' && reason === 'noTerm') return t('platform.save.problems.noTerm');
  if (field === 'planFrom' && reason === 'withLimits') {
    return t('platform.save.problems.withLimits');
  }
  if (field === 'features') return t('platform.save.problems.features');
  if (field === 'endsAt') return t('platform.save.endsBeforeStart');
  if (field) return t('platform.save.problems.field', { field, reason: reason ?? 'invalid' });
  return failedMessage(t, error, t('platform.save.failed'));
};
