import { useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import {
  useAddStaffRound,
  useEditStaffRound,
  useTakePhoneOrder,
  useTakeTableOrder,
} from '@/api/mutations';
import { refreshAfter } from '@/api/refreshAfter';
import { useToast } from '@/context/ToastContext';
import { ALREADY_PLACED_MS } from '@/lib/orderKey';
import {
  hasErrors,
  padRequest,
  phoneRequest,
  type PhoneDraft,
  type PhoneDraftErrors,
} from '@/lib/orderPad';
import { lastRound } from '@/lib/ticketPrinting';
import type { CartLine } from '@/types/cart';
import type { Order } from '@/types/order';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { PadTarget } from './padTarget';
import type { usePadTickets } from './usePadTickets';

/** The server's refusals a phone order words itself (the rest: "Couldn't send the order"). */
const PHONE_REFUSALS = [
  'pickup_unavailable',
  'area_not_served',
  'below_minimum',
  'ordering_unavailable',
  'mode_unavailable',
] as const;

type Of<K extends PadTarget['kind']> = Extract<PadTarget, { kind: K }>;

/**
 * Sending what's on the pad: a table's new order, a phone order, a round added or changed. A
 * counter sale is saved by its payment instead (CounterCheckout). What the server refuses is said
 * where it can be put right.
 */
export function usePadSend({
  target,
  setTarget,
  lines,
  guest,
  setGuest,
  kitchenNote,
  phone,
  shortBy,
  idempotencyKey,
  tickets: { printHere, printFlag, printAfter },
  setNotice,
  setStep,
  onPhoneTaken,
  onClose,
}: {
  target: PadTarget;
  setTarget: (target: PadTarget) => void;
  lines: CartLine[];
  guest: string;
  setGuest: (name: string) => void;
  kitchenNote: string;
  /** A phone order's details, what's missing of them, and the pickup time it will go with. */
  phone: {
    draft: PhoneDraft;
    errors: PhoneDraftErrors;
    pickupAt: string | null | undefined;
    onTried: () => void;
  };
  /** Still missing to the mode's minimum order. */
  shortBy: number;
  idempotencyKey: string;
  tickets: ReturnType<typeof usePadTickets>;
  setNotice: (notice: string) => void;
  setStep: (step: 'menu' | 'review') => void;
  onPhoneTaken?: ((order: Order, paidNow: boolean) => void) | undefined;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const client = useQueryClient();
  const take = useTakeTableOrder();
  const takePhone = useTakePhoneOrder();
  const addRound = useAddStaffRound();
  const editRound = useEditStaffRound();
  const sending =
    take.isPending || takePhone.isPending || addRound.isPending || editRound.isPending;
  // What an added round without a clear answer had in it: the server may have added that.
  const unansweredRound = useRef<string | null>(null);

  // Dishes it can't take as sent (taken off the menu, a size or extras changed): named on the
  // review, to take off or choose again (audit M10).
  const unavailable = (error: unknown) => {
    if (!isApiError(error, 'item_unavailable')) return false;
    // Read the menu again: a dish taken off it comes off the pad.
    void refreshAfter(client, 'menuChanged', region.id);
    setNotice(t('adminOrderPad.cantSend', { items: (error.body?.items ?? []).join(', ') }));
    setStep('review');
    return true;
  };

  const done = (message: string, order: Order, round: number, duration?: number) => {
    showToast(message, {
      tone: 'success',
      ...(duration !== undefined ? { duration } : {}),
      ...printAfter({ kind: 'sent', order, round }),
    });
    onClose();
  };
  const failed = (error: unknown) => {
    if (unavailable(error)) return;
    showToast(failedMessage(t, error, t('adminOrderPad.failed')), { tone: 'error' });
  };
  const note = kitchenNote.trim() || undefined;

  const sendPhone = (target: Of<'phone'>) => {
    const { draft, pickupAt } = phone;
    phone.onTried();
    if (hasErrors(phone.errors) || pickupAt === undefined || shortBy > 0) return;
    takePhone.mutate(
      {
        branchId: branch.id,
        body: phoneRequest(draft, target.mode, lines, {
          ...(note ? { kitchenNote: note } : {}),
          idempotencyKey,
          pickupAt,
          printHere,
        }),
      },
      {
        onSuccess: (order) => {
          showToast(t('adminOrderPad.phone.sent', { token: order.token ?? '–', order: order.id }), {
            tone: 'success',
            ...printAfter({ kind: 'sent', order, round: 1 }),
          });
          onPhoneTaken?.(order, draft.paidNow);
          onClose();
        },
        onError: (error) => {
          if (unavailable(error)) return;
          const code = error instanceof ApiError ? error.code : undefined;
          const known = PHONE_REFUSALS.find((c) => c === code);
          showToast(
            known
              ? t(`adminOrderPad.phone.refused.${known}`)
              : failedMessage(t, error, t('adminOrderPad.failed')),
            {
              tone: 'error',
            },
          );
        },
      },
    );
  };

  const saveRound = (target: Of<'edit'>) => {
    // A phone order still has its mode's minimum (a delivery its area's).
    if (shortBy > 0) {
      // Said on the review.
      setStep('review');
      return;
    }
    editRound.mutate(
      {
        branchId: branch.id,
        orderId: target.order.id,
        round: target.round.number,
        body: { kitchenNote: note, lines: padRequest(lines), ...printFlag },
      },
      {
        onSuccess: ({ order, refunded }) => {
          const saved = t('adminOrderPad.saved', { order: order.id });
          showToast(
            refunded > 0
              ? `${saved} · ${t('adminOrderPad.refund', { amount: money.format(refunded) })}`
              : saved,
            {
              tone: 'success',
              ...printAfter({
                kind: 'changed',
                order,
                round: target.round.number,
                before: target.round.items,
              }),
            },
          );
          onClose();
        },
        onError: failed,
      },
    );
  };

  const sendNew = (target: Of<'new'>) => {
    take.mutate(
      {
        branchId: branch.id,
        table: target.table,
        body: {
          customerName: guest.trim() || t('adminOrderPad.guest.default', { table: target.table }),
          kitchenNote: note,
          lines: padRequest(lines),
          idempotencyKey,
          ...printFlag,
        },
      },
      {
        onSuccess: (order) => done(t('adminOrderPad.sentNew', { order: order.id }), order, 1),
        onError: failed,
      },
    );
  };

  const sendRound = (target: Of<'add'>) => {
    const body = { kitchenNote: note, lines: padRequest(lines) };
    const sent = JSON.stringify(body);
    const earlier = unansweredRound.current;
    addRound.mutate(
      {
        branchId: branch.id,
        orderId: target.order.id,
        body: { ...body, idempotencyKey, ...printFlag },
      },
      {
        onSuccess: (order) => {
          // Changed since the first try, which went through: only the first is on the order.
          const changed = order.alreadyAdded !== undefined && earlier !== null && earlier !== sent;
          done(
            t(changed ? 'adminOrderPad.alreadyAdded' : 'adminOrderPad.sentAdd', {
              order: order.id,
            }),
            order,
            order.alreadyAdded ?? lastRound(order),
            changed ? ALREADY_PLACED_MS : undefined,
          );
        },
        onError: (error) => {
          // Paid while the pad was open: its bill never goes up, so the dishes become a new
          // order for the same guest, on review to check and send (audit H3).
          if (isApiError(error, 'bill_paid')) {
            const name = target.order.customerName;
            setTarget({ kind: 'new', table: target.table, guest: name });
            setGuest(name);
            setStep('review');
            setNotice(t('adminOrderPad.billPaid', { order: target.order.id, name }));
            return;
          }
          const refused = error instanceof ApiError && !error.isNetworkError && error.status < 500;
          if (!refused) unansweredRound.current ??= sent;
          failed(error);
        },
      },
    );
  };

  const send = () => {
    if (target.kind === 'phone') sendPhone(target);
    else if (target.kind === 'edit') saveRound(target);
    else if (target.kind === 'new') sendNew(target);
    else if (target.kind === 'add') sendRound(target);
  };

  return { send, sending, unavailable };
}
