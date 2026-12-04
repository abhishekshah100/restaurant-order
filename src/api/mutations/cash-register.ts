'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAdminToken } from '@/hooks/useAdminSession';
import type {
  CashMovementRequest,
  CloseRegisterRequest,
  EditCashMoveRequest,
  EditFloatRequest,
  OpenRegisterRequest,
} from '../contracts';
import { api } from '../endpoints';
import { branchOf, refreshAfter } from '../refreshAfter';
import { requireToken } from './shared';

/* ---------- Cash register ---------- */

/** POST …/cash-register/open: the drawer opens with a float. */
export function useOpenRegister() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: OpenRegisterRequest }) =>
      api.openRegister(requireToken(token), branchId, body),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/** POST …/cash-register/movements: cash paid in or out. */
export function useMoveCash() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: CashMovementRequest }) =>
      api.moveCash(requireToken(token), branchId, body),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/**
 * POST …/cash-register/movements/:id/reverse: a wrong cash in or out undone while the drawer is
 * open (kept, struck through, left out of the sums), with why.
 */
export function useReverseCashMove() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, id, note }: { branchId: string; id: string; note: string }) =>
      api.reverseCashMove(requireToken(token), branchId, id, note),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/**
 * PATCH …/cash-register/movements/:id: a wrong cash in or out corrected while the drawer is open
 * (its amount, reason, note); it shows what it was first.
 */
export function useEditCashMove() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({
      branchId,
      id,
      body,
    }: {
      branchId: string;
      id: string;
      body: EditCashMoveRequest;
    }) => api.editCashMove(requireToken(token), branchId, id, body),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/** PATCH …/cash-register/float: the open drawer's opening balance corrected, with why. */
export function useEditFloat() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: EditFloatRequest }) =>
      api.editFloat(requireToken(token), branchId, body),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/** POST …/cash-register/close: the count (409 count_differs until a difference has a reason). */
export function useCloseRegister() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: CloseRegisterRequest }) =>
      api.closeRegister(requireToken(token), branchId, body),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/** POST …/cash-register/days/:day/sign-off: a manager accepts the day's register. */
export function useSignOffCashDay() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, day, note }: { branchId: string; day: string; note?: string }) =>
      api.signOffCashDay(requireToken(token), branchId, day, note),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/** POST …/cash-register/sessions/:id/check: a manager checked a drawer that needed it. */
export function useCheckCashSession() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, id, note }: { branchId: string; id: string; note?: string }) =>
      api.checkCashSession(requireToken(token), branchId, id, note),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}

/** PATCH …/cash-register/limit: how big a difference can be before it needs review. */
export function useSetCashLimit() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, differenceLimit }: { branchId: string; differenceLimit: number }) =>
      api.setCashLimit(requireToken(token), branchId, differenceLimit),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'cashChanged', branchOf(variables)),
  });
}
