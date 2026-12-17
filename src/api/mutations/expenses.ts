'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAdminToken } from '@/hooks/useAdminSession';
import type { AddExpenseRequest, EditExpenseRequest, PaymentProofRequest } from '../contracts';
import { api } from '../endpoints';
import { branchOf, refreshAfter } from '../refreshAfter';
import { requireToken } from './shared';

/* ---------- Expenses ---------- */

/** An expense changed: the list and, paid from the drawer, the cash register are read again. */
function useExpenseMutation<V extends { branchId: string }, R>(
  call: (token: string, variables: V) => Promise<R>,
) {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: (variables: V) => call(requireToken(token), variables),
    onSettled: (_data, _error, variables) =>
      refreshAfter(client, 'expensesChanged', branchOf(variables)),
  });
}

/** POST …/expenses */
export const useAddExpense = () =>
  useExpenseMutation((token, { branchId, body }: { branchId: string; body: AddExpenseRequest }) =>
    api.addExpense(token, branchId, body),
  );

/** PATCH …/expenses/:id */
export const useEditExpense = () =>
  useExpenseMutation(
    (token, { branchId, id, body }: { branchId: string; id: string; body: EditExpenseRequest }) =>
      api.editExpense(token, branchId, id, body),
  );

/** POST …/expenses/:id/cancel: kept, with why, and left out of the sums. */
export const useCancelExpense = () =>
  useExpenseMutation(
    (token, { branchId, id, reason }: { branchId: string; id: string; reason: string }) =>
      api.cancelExpense(token, branchId, id, reason),
  );

/** POST …/expenses/categories */
export const useAddExpenseCategory = () =>
  useExpenseMutation((token, { branchId, name }: { branchId: string; name: string }) =>
    api.addExpenseCategory(token, branchId, name),
  );

/** PATCH …/expenses/categories/:id: renamed, hidden or shown again. */
export const useEditExpenseCategory = () =>
  useExpenseMutation(
    (
      token,
      {
        branchId,
        id,
        body,
      }: { branchId: string; id: string; body: { name?: string; hidden?: boolean } },
    ) => api.editExpenseCategory(token, branchId, id, body),
  );

/** POST …/expenses/proofs: a bill photo kept privately; its key. */
export function useUploadExpenseProof() {
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: PaymentProofRequest }) =>
      api.uploadExpenseProof(requireToken(token), branchId, body),
  });
}
