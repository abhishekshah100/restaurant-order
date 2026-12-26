import { isBackendEnabled } from '@/api/backend';
import { useGuestHistory } from '@/api/hooks';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * How often the guest with this number didn't come to a booking at the branch, in the last six
 * months (the booking rules can ask them for a deposit). 0 until the number is complete, and
 * without the server, which keeps it.
 */
export function useGuestNoShows(phone: string | undefined): number {
  const { branch, region } = useAdminWorkspace();
  const { length, pattern } = region.mobile;
  const complete =
    phone !== undefined && phone.length === length && new RegExp(pattern).test(phone);
  const history = useGuestHistory(branch.id, complete ? phone : null, isBackendEnabled()).data;
  return complete ? (history?.noShows ?? 0) : 0;
}
