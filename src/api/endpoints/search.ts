import { apiPost } from '../client';
import type { StaffSearchResponse } from '../contracts';
import { bearer, seg } from './shared';

/* Staff's one search box. */

export const searchApi = {
  // A POST: a guest's name or number stays out of the address, so out of every log.
  staffSearch: (token: string, branchId: string, q: string) =>
    apiPost<StaffSearchResponse>(`admin/branches/${seg(branchId)}/search`, { q }, bearer(token)),
};
