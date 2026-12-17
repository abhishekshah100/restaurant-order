import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { MovementList } from '@/components/admin/cash/CashRegister';
import { PaymentsTab } from '@/components/admin/purchasing/PaymentsTab';
import { PaySupplierDialog } from '@/components/admin/purchasing/PaySupplierDialog';
import { SupplierAccountDialog } from '@/components/admin/purchasing/SupplierAccountDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { CashSession } from '@/api/contracts';
import type { PayablesResponse, SupplierAccount } from '@/types/purchasing';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Purchases › Payments: the start card, what's owed with the late ones first, a supplier's bills
 * and history, paying (what's missing says so; more than what's owed must be meant; refused when
 * someone paid meanwhile), cancelling with why, and the cash register's entry for it.
 */

const TODAY = '2026-12-17';
const start = vi.fn();
const pay = vi.fn();
const cancel = vi.fn();
let payables: PayablesResponse;

const none = { owed: 0, credit: 0, overdue: 0, dueSoon: 0, bought: 0, paid: 0 };
const started: PayablesResponse = {
  startedOn: '2026-12-01',
  from: '2026-12-01',
  to: TODAY,
  total: { owed: 1500.5, credit: 0, overdue: 400, dueSoon: 0, bought: 2500, paid: 1000 },
  suppliers: [
    { ...none, id: 's1', name: 'Metro', owed: 1100.5, openBills: 1, unconfirmed: 0 },
    {
      ...none,
      id: 's2',
      name: 'Dairy',
      owed: 400,
      overdue: 400,
      nextDue: '2026-12-10',
      openBills: 1,
      unconfirmed: 1,
      bought: 2500,
      paid: 1000,
    },
  ],
};
const account: SupplierAccount = {
  startedOn: '2026-12-01',
  supplier: { id: 's2', name: 'Dairy', paymentTermsDays: 15 },
  owed: 700,
  credit: 0,
  overdue: 400,
  opening: { amount: 500, due: 300 },
  bills: [
    {
      id: 'r1',
      number: 7,
      invoiceNumber: 'INV-9',
      receivedAt: '2026-12-02T05:00:00Z',
      dueOn: '2026-12-10',
      amount: 1000,
      typed: true,
      returned: 0,
      due: 400,
      overdue: true,
    },
  ],
  history: [
    {
      kind: 'payment',
      id: 'p1',
      day: '2026-12-05',
      amount: 600,
      method: 'bank',
      supplier: { id: 's2', name: 'Dairy' },
      bills: [{ id: 'r1', number: 7, amount: 600 }],
      added: { at: '2026-12-05T05:00:00Z', by: 'Asha' },
    },
    {
      kind: 'payment',
      id: 'p2',
      day: '2026-12-04',
      amount: 90,
      method: 'cash',
      supplier: { id: 's2', name: 'Dairy' },
      bills: [],
      added: { at: '2026-12-04T05:00:00Z', by: 'Asha' },
      cancelled: { at: '2026-12-04T06:00:00Z', by: 'Asha', reason: 'Typed twice' },
    },
  ],
};

vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  usePayables: () => ({ data: payables }),
  useSupplierAccount: () => ({ data: { pages: [account] }, hasNextPage: false }),
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useStartSupplierPayments: () => ({ mutate: start, isPending: false }),
  usePaySupplier: () => ({ mutate: pay, isPending: false }),
  useCancelSupplierPayment: () => ({ mutate: cancel, isPending: false }),
}));

// jsdom has no ResizeObserver (the dialog's scroll hints watch its size).
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['cash.manage', 'cash.review', 'purchase.view', 'purchase.pay'],
} as unknown as AdminBranch;

const show = (children: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {children}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

beforeEach(() => {
  for (const fn of [start, pay, cancel]) fn.mockReset();
  payables = started;
});

describe('the Payments tab', () => {
  it('explains itself and starts from the day picked', async () => {
    payables = { from: '2026-12-01', to: TODAY, total: none, suppliers: [] };
    show(<PaymentsTab today={TODAY} />);
    fireEvent.change(await screen.findByLabelText(/Start from/), {
      target: { value: '2026-12-18' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start keeping track' }));
    expect(screen.getByText(/Pick a day from/)).toBeTruthy();
    expect(start).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Start from/), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start keeping track' }));
    expect(start.mock.calls[0]?.[0]).toMatchObject({ from: '2026-12-01' });
  });

  it('lists the late supplier first; the day cannot move once a payment is in', async () => {
    show(<PaymentsTab today={TODAY} />);
    const cards = await screen.findAllByRole('button', { name: /see bills and payments/ });
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Dairy: see bills and payments',
      'Metro: see bills and payments',
    ]);
    expect(within(cards[0] as HTMLElement).getByText('1 bill needs its price')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change the day' })).toBeNull();
  });
});

describe('a supplier', () => {
  it('shows the open bills and what was paid, and cancels a payment only with why', async () => {
    show(<SupplierAccountDialog supplierId="s2" today={TODAY} onClose={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /Delivery #7.*INV-9.*was due/ })).toBeTruthy();
    expect(screen.getByText('Cancelled: Typed twice')).toBeTruthy();
    // Only the live payment can be cancelled.
    const cancels = screen.getAllByRole('button', { name: 'Cancel payment' });
    expect(cancels).toHaveLength(1);
    fireEvent.click(cancels[0] as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel payment' }));
    expect(screen.getByText('Say why.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Why?'), { target: { value: ' Wrong ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel payment' }));
    expect(cancel.mock.calls[0]?.[0]).toMatchObject({ id: 'p1', reason: 'Wrong' });
  });
});

describe('paying', () => {
  const open = () => show(<PaySupplierDialog account={account} today={TODAY} onClose={vi.fn()} />);

  it('fills the amount from the bills ticked, and says what is missing', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Save payment' }));
    expect(screen.getByText('Enter how much you paid.')).toBeTruthy();
    expect(screen.getByText('Choose how you paid.')).toBeTruthy();
    expect(pay).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: /Delivery #7/ }));
    expect((screen.getByLabelText(/^Amount/) as HTMLInputElement).value).toBe('400');
    fireEvent.click(screen.getByRole('radio', { name: /Bank/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Save payment of/ }));
    expect(pay.mock.calls[0]?.[0]).toMatchObject({
      id: 's2',
      body: { amount: 400, method: 'bank', day: TODAY, bills: ['r1'] },
    });
    expect(pay.mock.calls[0]?.[0].body).not.toHaveProperty('advance');
  });

  it('saves more than is owed only when it is meant', async () => {
    open();
    fireEvent.change(await screen.findByLabelText(/^Amount/), { target: { value: '800' } });
    fireEvent.click(screen.getByRole('radio', { name: /Bank/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Save payment of/ }));
    expect(pay).not.toHaveBeenCalled();
    expect(screen.getByText(/Tick this if you meant to pay more/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /the supplier keeps the extra/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Save payment of/ }));
    expect(pay.mock.calls[0]?.[0]).toMatchObject({ body: { amount: 800, advance: true } });
  });

  it('says what is left when someone paid meanwhile', async () => {
    pay.mockImplementation((_body, { onError }: { onError: (e: unknown) => void }) =>
      onError(new ApiError(409, '', { error: 'payment_exceeds', owed: 250 })),
    );
    open();
    fireEvent.change(await screen.findByLabelText(/^Amount/), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('radio', { name: /Bank/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Save payment of/ }));
    expect(await screen.findByText(/Only .*250.* is to pay now/)).toBeTruthy();
  });
});

it('keeps its cash register entry out of Edit and Reverse, with a link to it', async () => {
  const session = {
    id: 'c1',
    movements: [
      {
        id: 'm1',
        kind: 'out',
        amount: 300,
        reason: 'supplier',
        note: 'Dairy',
        at: '2026-12-17T05:00:00Z',
        by: 'Asha',
      },
    ],
  } as unknown as CashSession;
  show(<MovementList session={session} onEdit={vi.fn()} onReverse={vi.fn()} />);
  expect(await screen.findByText('Supplier payment')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Edit|Reverse/ })).toBeNull();
  expect(screen.getByRole('link', { name: 'See supplier payments' }).getAttribute('href')).toMatch(
    /^\/admin\/dashboard\/purchasing\/?\?tab=payments$/,
  );
});
