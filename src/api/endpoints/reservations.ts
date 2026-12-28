import type { GuestHistory, KnownGuest, Reservation, ReservationRules } from '@/types/admin';
import { apiGet, apiPatch, apiPost } from '../client';
import type {
  DepositChangeRequest,
  DepositSettleRequest,
  DepositRequest,
  ReservationInput,
  ReservationsFilter,
  ReservationsResponse,
  SetReservationStatusRequest,
} from '../contracts';
import { bearer, searchOf, seg } from './shared';

/** Reservations, deposits and reminders. */
export const reservationsApi = {
  recordDeposit: (token: string, branchId: string, id: string, body: DepositRequest) =>
    apiPost<Reservation>(
      `admin/branches/${seg(branchId)}/reservations/${seg(id)}/deposit`,
      body,
      bearer(token),
    ),
  changeDeposit: (token: string, branchId: string, id: string, body: DepositChangeRequest) =>
    apiPatch<Reservation>(
      `admin/branches/${seg(branchId)}/reservations/${seg(id)}/deposit`,
      body,
      bearer(token),
    ),
  settleDeposit: (token: string, branchId: string, id: string, body: DepositSettleRequest) =>
    apiPost<Reservation>(
      `admin/branches/${seg(branchId)}/reservations/${seg(id)}/deposit/settle`,
      body,
      bearer(token),
    ),
  reservationReminded: (token: string, branchId: string, id: string) =>
    apiPost<Reservation>(
      `admin/branches/${seg(branchId)}/reservations/${seg(id)}/reminded`,
      {},
      bearer(token),
    ),
  guestHistory: (token: string, branchId: string, phone: string) =>
    apiGet<GuestHistory>(
      `admin/branches/${seg(branchId)}/reservations/guests/${seg(phone)}`,
      bearer(token),
    ),
  // A POST: the number stays out of the address, so out of every log.
  knownGuest: (token: string, branchId: string, phone: string) =>
    apiPost<KnownGuest>(`admin/branches/${seg(branchId)}/guests/known`, { phone }, bearer(token)),
  setReservationRules: (token: string, branchId: string, rules: ReservationRules) =>
    apiPatch<ReservationRules>(
      `admin/branches/${seg(branchId)}/reservations/rules`,
      rules,
      bearer(token),
    ),
  reservations: (token: string, branchId: string, filter: ReservationsFilter = {}) =>
    apiGet<ReservationsResponse>(
      `admin/branches/${seg(branchId)}/reservations${searchOf(filter)}`,
      bearer(token),
    ),
  createReservation: (token: string, branchId: string, body: ReservationInput) =>
    apiPost<Reservation>(`admin/branches/${seg(branchId)}/reservations`, body, bearer(token)),
  updateReservation: (token: string, branchId: string, id: string, body: ReservationInput) =>
    apiPatch<Reservation>(
      `admin/branches/${seg(branchId)}/reservations/${seg(id)}`,
      body,
      bearer(token),
    ),
  setReservationStatus: (
    token: string,
    branchId: string,
    id: string,
    body: SetReservationStatusRequest,
  ) =>
    apiPatch<Reservation>(
      `admin/branches/${seg(branchId)}/reservations/${seg(id)}/status`,
      body,
      bearer(token),
    ),
};
