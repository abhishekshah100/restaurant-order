import { isBackendEnabled } from '@/api/backend';
import { useCurrentShift, useMyRota } from '@/api/hooks';
import { hasFeature } from '@/lib/adminPlan';
import { isOwner } from '@/lib/adminNav';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * Whether the home shows this person's own shift parts (Shift in, My rota, My shift). Always for
 * staff. For an owner only while they work shifts: they're on shift, or the published rota has
 * a shift, leave or a swap of theirs.
 */
export function useOwnShifts() {
  const { branch, can } = useAdminWorkspace();
  const owner = isOwner(can);
  const read = owner && isBackendEnabled() && hasFeature(branch, 'shifts');
  const shift = useCurrentShift(branch.id, read).data;
  const rota = useMyRota(branch.id, read).data;
  if (!owner) return true;
  return !!shift || (!!rota && rota.shifts.length + rota.timeOff.length + rota.swaps.length > 0);
}
