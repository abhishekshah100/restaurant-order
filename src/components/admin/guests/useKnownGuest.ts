import { isBackendEnabled } from '@/api/backend';
import { useKnownGuestRead } from '@/api/hooks';
import { mobileError } from '@/lib/phone';
import type { KnownGuest } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * What the branch knows of the caller with this number, once it's complete; nothing for a new
 * guest, or without the server, which keeps it. `phone` undefined: not asked.
 */
export function useKnownGuest(phone: string | undefined): KnownGuest | undefined {
  const { branch, region } = useAdminWorkspace();
  const complete = phone !== undefined && !mobileError(phone, region.mobile);
  const guest = useKnownGuestRead(branch.id, complete ? phone : null, isBackendEnabled()).data;
  return complete && guest?.known ? guest : undefined;
}
