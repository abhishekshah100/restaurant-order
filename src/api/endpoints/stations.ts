import { apiDelete, apiGet, apiPatch, apiPost } from '../client';
import type { StationAssignRequest, StationChangeRequest, StationsResponse } from '../contracts';
import { bearer, seg } from './shared';

const base = (branchId: string) => `admin/branches/${seg(branchId)}/stations`;

/** Preparation stations (backend only). */
export const stationsApi = {
  stations: (token: string, branchId: string) =>
    apiGet<StationsResponse>(base(branchId), bearer(token)),
  addStation: (token: string, branchId: string, name: string) =>
    apiPost<StationsResponse>(base(branchId), { name }, bearer(token)),
  changeStation: (token: string, branchId: string, station: string, body: StationChangeRequest) =>
    apiPatch<StationsResponse>(`${base(branchId)}/${seg(station)}`, body, bearer(token)),
  orderStations: (token: string, branchId: string, order: string[]) =>
    apiPost<StationsResponse>(`${base(branchId)}/order`, { order }, bearer(token)),
  removeStation: (token: string, branchId: string, station: string) =>
    apiDelete(`${base(branchId)}/${seg(station)}`, bearer(token)),
  assignStations: (token: string, branchId: string, body: StationAssignRequest) =>
    apiPatch<StationsResponse>(`${base(branchId)}/assignments`, body, bearer(token)),
};
