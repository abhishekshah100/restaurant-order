import { apiGet, apiPatch } from '../client';
import type {
  GuestLegal,
  LegalDoc,
  LegalText,
  PlatformLegal,
  RestaurantLegal,
  SavePlatformLegalRequest,
} from '../contracts';
import { bearer, seg } from './shared';

const platformKey = (key: string): RequestInit => ({ headers: { 'X-Dev-Key': key } });

/** The privacy notice and terms of use (backend only; ADR-071). */
export const legalApi = {
  /** GET /legal/:doc?branchId= */
  guestLegal: (doc: LegalDoc, branchId: string | null) =>
    apiGet<GuestLegal>(
      `legal/${seg(doc)}${branchId ? `?branchId=${encodeURIComponent(branchId)}` : ''}`,
    ),
  /** GET /platform/legal */
  platformLegal: (key: string) => apiGet<PlatformLegal>('platform/legal', platformKey(key)),
  /** PATCH /platform/legal/:doc */
  savePlatformLegal: (key: string, doc: LegalDoc, body: SavePlatformLegalRequest) =>
    apiPatch<LegalText>(`platform/legal/${seg(doc)}`, body, platformKey(key)),
  /** GET /admin/branches/:branchId/legal */
  restaurantLegal: (token: string, branchId: string) =>
    apiGet<RestaurantLegal>(`admin/branches/${seg(branchId)}/legal`, bearer(token)),
  /** PATCH /admin/branches/:branchId/legal/:doc (empty: Restova's default again) */
  saveRestaurantLegal: (token: string, branchId: string, doc: LegalDoc, body: string) =>
    apiPatch<RestaurantLegal>(
      `admin/branches/${seg(branchId)}/legal/${seg(doc)}`,
      { body },
      bearer(token),
    ),
};
