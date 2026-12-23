import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '@/api/client';
import type { HandBack } from '@/api/contracts';
import { HandBackDialog, HandBackRow, handBackWays } from '@/components/admin/payments/HandBacks';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { refundState } from '@/lib/adminPayments';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Audit M6 (ADR-107): money an order's change gives back to a guest who paid in person waits in
 * To collect until whoever hands it over confirms it, the way it went.
 */

interface Handlers {
  onSuccess: () => void;
  onError: (error: unknown) => void;
}
const sent: { method?: string; seq: number; orderId: string }[] = [];
const answers: ((handlers: Handlers) => void)[] = [];
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useRefundReceived: () => ({
    isPending: false,
    mutate: (variables: (typeof sent)[number], handlers: Handlers) => {
      sent.push(variables);
      answers.shift()?.(handlers);
    },
  }),
}));
const toasts: string[] = [];
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: (message: string) => toasts.push(message) }),
}));
// jsdom doesn't lay anything out: the dialog only watches its size for scroll hints.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);

describe('the ways to hand it back', () => {
  it('lists cash first and starts on the way the guest paid, else cash', () => {
    expect(handBackWays(['card', 'upi', 'cash'], 'upi')).toEqual({
      ways: ['cash', 'card', 'upi'],
      start: 'upi',
    });
    expect(handBackWays(['card'], 'fonepay')).toEqual({ ways: ['cash', 'card'], start: 'cash' });
    expect(handBackWays(['card', 'cash']).start).toBe('cash');
  });

  it('words a waiting refund: online on its way, in person to hand back', () => {
    expect(refundState({ status: 'started', channel: 'online' })).toBe('refundStarted');
    expect(refundState({ status: 'started', channel: 'inPerson' })).toBe('refundToHand');
    expect(refundState({ status: 'done', channel: 'inPerson' })).toBe('refundDone');
  });
});

describe('handing it back', () => {
  const region = testBranch();
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions: ['payments.collect'],
  } as unknown as AdminBranch;
  const handBack: HandBack = {
    order: 'A105',
    seq: 2,
    amount: 120,
    reason: 'changed',
    at: '2026-12-17T08:00:00Z',
    mode: 'dineIn',
    table: 4,
    name: 'Asha',
    paidWith: 'upi',
  };
  const show = () =>
    render(
      <ApiTestProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <HandBackDialog handBack={handBack} onClose={() => undefined} />
        </AdminWorkspaceProvider>
      </ApiTestProvider>,
    );

  it('lists it with its order, why and amount, and opens the order or the hand-back', () => {
    const opened: string[] = [];
    let pressed = 0;
    render(
      <ApiTestProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <ul>
            <HandBackRow
              handBack={{ ...handBack, reason: 'cancelled' }}
              onOpenOrder={(id) => opened.push(id)}
              onHandBack={() => (pressed += 1)}
            />
          </ul>
        </AdminWorkspaceProvider>
      </ApiTestProvider>,
    );
    expect(screen.getByText('#A105 · Asha')).toBeInTheDocument();
    expect(screen.getByText(/Order cancelled/)).toBeInTheDocument();
    expect(screen.getByText('₹120')).toBeInTheDocument();
    fireEvent.click(screen.getByText('#A105 · Asha'));
    fireEvent.click(screen.getByRole('button', { name: /Hand back/ }));
    expect(opened).toEqual(['A105']);
    expect(pressed).toBe(1);
  });

  it('starts on the way the guest paid, and sends the way chosen', async () => {
    show();
    expect(await screen.findByRole('radio', { name: /UPI/ })).toBeChecked();
    expect(screen.getByRole('note')).toHaveTextContent('not the cash drawer');
    fireEvent.click(screen.getByRole('radio', { name: /Cash/ }));
    expect(screen.getByRole('note')).toHaveTextContent('in cash now');
    answers.push(({ onError }) => onError(new ApiError(409, 'x', { error: 'register_closed' })));
    fireEvent.click(screen.getByRole('button', { name: /^Handed back/ }));
    expect(sent.at(-1)).toMatchObject({ orderId: 'A105', seq: 2, method: 'cash' });
    expect(toasts.at(-1)).toBe('The drawer is closed. Open it first.');
  });
});
