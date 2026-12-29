'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAdminToken } from '@/hooks/useAdminSession';
import type {
  BillInput,
  OrderInput,
  PurchasingSettings,
  Receipt,
  ReceiptInput,
  ReturnInput,
  SupplierInput,
  SupplierItemInput,
  SupplierPaymentInput,
} from '@/types/purchasing';
import type { PaymentProofRequest } from '../contracts';
import { api } from '../endpoints';
import { branchOf, refreshAfter } from '../refreshAfter';
import { priceChangesQuery, receiptQuery } from '../staffQueries';
import { requireToken } from './shared';

/* ---------- Purchasing ---------- */

/** Purchasing changed: it, and the stock it moves, are read again. */
function usePurchasingMutation<V extends { branchId: string }, R>(
  call: (token: string, variables: V) => Promise<R>,
  /** A supplier paid: the cash register is read again too (it may have paid). */
  changed: 'purchasingChanged' | 'supplierPaid' = 'purchasingChanged',
) {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: (variables: V) => call(requireToken(token), variables),
    onSettled: (_data, _error, variables) => refreshAfter(client, changed, branchOf(variables)),
  });
}

export const useSaveSupplier = () =>
  usePurchasingMutation((token, v: { branchId: string; id?: string; body: SupplierInput }) =>
    v.id
      ? api.updateSupplier(token, v.branchId, v.id, v.body)
      : api.createSupplier(token, v.branchId, v.body),
  );

export const useArchiveSupplier = () =>
  usePurchasingMutation((token, v: { branchId: string; id: string }) =>
    api.archiveSupplier(token, v.branchId, v.id),
  );

export const useSetSupplierItems = () =>
  usePurchasingMutation((token, v: { branchId: string; id: string; items: SupplierItemInput[] }) =>
    api.setSupplierItems(token, v.branchId, v.id, v.items),
  );

/** Added to other branches: their purchasing is read again too. */
export const useCopySupplier = () => {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: (v: { branchId: string; id: string; branchIds: string[] }) =>
      api.copySupplier(requireToken(token), v.branchId, v.id, v.branchIds),
    onSettled: (_data, _error, v) =>
      Promise.all(
        [v.branchId, ...v.branchIds].map((id) => refreshAfter(client, 'purchasingChanged', id)),
      ),
  });
};

export const useSavePurchaseOrder = () =>
  usePurchasingMutation((token, v: { branchId: string; id?: string; body: OrderInput }) =>
    v.id
      ? api.updatePurchaseOrder(token, v.branchId, v.id, {
          lines: v.body.lines,
          ...(v.body.expectedOn ? { expectedOn: v.body.expectedOn } : {}),
          ...(v.body.note ? { note: v.body.note } : {}),
        })
      : api.createPurchaseOrder(token, v.branchId, v.body),
  );

export const usePurchaseOrderStep = () =>
  usePurchasingMutation(
    (token, v: { branchId: string; id: string; step: 'approve' | 'send' | 'cancel' | 'close' }) =>
      api.purchaseOrderStep(token, v.branchId, v.id, v.step),
  );

export const useSetPurchasingSettings = () =>
  usePurchasingMutation((token, v: { branchId: string; body: Partial<PurchasingSettings> }) =>
    api.setPurchasingSettings(token, v.branchId, v.body),
  );

/** Done as soon as the server has it: the window closes, the lists load again behind it. */
export function useReceive() {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: (v: { branchId: string; body: ReceiptInput }) =>
      api.receive(requireToken(token), v.branchId, v.body),
    onSettled: (_data, _error, { branchId }) => {
      void refreshAfter(client, 'purchasingChanged', branchId);
    },
  });
}

/**
 * A delivery's prices changed or accepted: the server's answer shows at once, and what's settled in
 * it leaves Prices to check; everything loads again behind it.
 */
function useDeliveryPrices<V extends { branchId: string }>(
  call: (token: string, variables: V) => Promise<Receipt>,
) {
  const client = useQueryClient();
  const token = useAdminToken();
  return useMutation({
    mutationFn: (variables: V) => call(requireToken(token), variables),
    onSuccess: (receipt, { branchId }) => {
      const toCheck = receipt.lines.filter((l) => l.flagged || l.pricePending).map((l) => l.id);
      client.setQueryData(receiptQuery(token, branchId, receipt.id).queryKey, receipt);
      client.setQueryData(
        priceChangesQuery(token, branchId).queryKey,
        (list) =>
          list && {
            changes: list.changes.filter(
              (c) => c.receiptId !== receipt.id || toCheck.includes(c.lineId),
            ),
          },
      );
    },
    onSettled: (_data, _error, { branchId }) => {
      void refreshAfter(client, 'purchasingChanged', branchId);
    },
  });
}

export const useConfirmPrices = () =>
  useDeliveryPrices(
    (token, v: { branchId: string; id: string; lines: { lineId: string; price: number }[] }) =>
      api.confirmPrices(token, v.branchId, v.id, v.lines),
  );

/** A raised price accepted, or put back (Undo). */
export const useAcceptPrice = () =>
  useDeliveryPrices(
    (token, v: { branchId: string; id: string; body: Parameters<typeof api.acceptPrice>[3] }) =>
      api.acceptPrice(token, v.branchId, v.id, v.body),
  );

export const useCreatePurchaseReturn = () =>
  usePurchasingMutation((token, v: { branchId: string; body: ReturnInput }) =>
    api.createPurchaseReturn(token, v.branchId, v.body),
  );

/* Supplier bills and payments. */

/** POST …/purchasing/payments/start: deliveries from that day are bills to pay. */
export const useStartSupplierPayments = () =>
  usePurchasingMutation((token, v: { branchId: string; from: string }) =>
    api.startSupplierPayments(token, v.branchId, v.from),
  );

export const useSetSupplierOpening = () =>
  usePurchasingMutation((token, v: { branchId: string; id: string; amount: number }) =>
    api.setSupplierOpening(token, v.branchId, v.id, v.amount),
  );

export const useSetSupplierBill = () =>
  usePurchasingMutation((token, v: { branchId: string; id: string; body: BillInput }) =>
    api.setSupplierBill(token, v.branchId, v.id, v.body),
  );

export const useSetReturnCredit = () =>
  usePurchasingMutation((token, v: { branchId: string; id: string; credit: number | null }) =>
    api.setReturnCredit(token, v.branchId, v.id, v.credit),
  );

export const usePaySupplier = () =>
  usePurchasingMutation(
    (token, v: { branchId: string; id: string; body: SupplierPaymentInput }) =>
      api.paySupplier(token, v.branchId, v.id, v.body),
    'supplierPaid',
  );

/** Kept, with why; its bills are owed again. */
export const useCancelSupplierPayment = () =>
  usePurchasingMutation(
    (token, v: { branchId: string; id: string; reason: string }) =>
      api.cancelSupplierPayment(token, v.branchId, v.id, v.reason),
    'supplierPaid',
  );

/** POST …/purchasing/proofs: an invoice photo kept privately; its key. */
export function useUploadPurchaseProof() {
  const token = useAdminToken();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: PaymentProofRequest }) =>
      api.uploadPurchaseProof(requireToken(token), branchId, body),
  });
}
