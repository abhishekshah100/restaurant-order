import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { ReceiptDialog } from '@/components/admin/purchasing/ReceiptDialog';
import { ReceiptsTab } from '@/components/admin/purchasing/ReceiptsTab';
import { ReceiveDialog } from '@/components/admin/purchasing/ReceiveDialog';
import { TodayTab } from '@/components/admin/purchasing/TodayTab';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { DOUBLE_TAP_MS } from '@/lib/constants';
import type { AdminBranch } from '@/types/admin';
import type { PriceChange, PurchaseOrder, Receipt, Supplier } from '@/types/purchasing';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A supplier's new price accepted (restaurant-backend › ADR-129): one tap on Prices to check or in
 * the delivery, with Undo; and how far above the expected one a price is, as it's typed.
 */

const KG = { name: 'kg', size: 1, unit: 'kg' } as const;
const delivery = (paneer: Partial<Receipt['lines'][number]> = {}): Receipt => ({
  id: 'r1',
  number: 12,
  supplier: { id: 's1', name: 'Fresh Dairy' },
  receivedAt: '2026-12-29T04:00:00Z',
  receivedBy: 'Hari',
  total: 1000,
  tax: 0,
  lines: [
    {
      id: 'l1',
      ingredientId: 'i1',
      name: 'Paneer',
      pack: KG,
      quantity: 2,
      rejected: 0,
      returned: 0,
      price: 500,
      expectedPrice: 420,
      taxRate: 0,
      flagged: true,
      pricePending: false,
      ...paneer,
    },
  ],
});
const change = (over: Partial<PriceChange> = {}): PriceChange => ({
  receiptId: 'r1',
  receiptNumber: 12,
  receivedAt: '2026-12-29T04:00:00Z',
  supplier: 'Fresh Dairy',
  lineId: 'l1',
  name: 'Paneer',
  pack: KG,
  price: 500,
  expectedPrice: 420,
  flagged: true,
  pricePending: false,
  ...over,
});
const order: PurchaseOrder = {
  id: 'o7',
  number: 7,
  supplier: { id: 's1', name: 'Fresh Dairy' },
  status: 'sent',
  createdAt: '2026-12-28T04:00:00Z',
  needsApproval: false,
  lines: [
    {
      id: 'ol1',
      ingredientId: 'i1',
      name: 'Paneer',
      pack: KG,
      quantity: 2,
      received: 0,
      price: 420,
      taxRate: 0,
    },
  ],
};
const supplier: Supplier = {
  id: 's1',
  name: 'Fresh Dairy',
  openOrders: 0,
  items: [{ ingredientId: 'i1', name: 'Paneer', pack: KG, price: 420, preferred: true }],
};

/** What the server has now. */
let kept: { receipt: Receipt; changes: PriceChange[] };
/** The orders are being read, and the answer doesn't come. */
let waiting = false;
type Body = { lineId: string; price: number; accepted: boolean };
const accept = vi.fn<(id: string, body: Body) => Promise<Receipt>>();
/** The clock, moved on between tests: a tap right after an answer is the last one's double. */
let later = 0;
const clock = Date.now.bind(Date);
vi.spyOn(Date, 'now').mockImplementation(() => clock() + later);
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return {
    api: {
      ...api,
      purchaseOrders: () =>
        waiting ? new Promise(() => {}) : Promise.resolve({ orders: [order], priceAlert: 10 }),
      purchaseOrder: () => Promise.resolve(order),
      suppliers: () => Promise.resolve({ suppliers: [supplier] }),
      ingredients: () => Promise.resolve({ ingredients: [], categories: [] }),
      priceChanges: () => Promise.resolve({ changes: kept.changes }),
      receipts: () => Promise.resolve({ receipts: [kept.receipt] }),
      receipt: () => Promise.resolve(kept.receipt),
      purchaseReturns: () => Promise.resolve({ returns: [] }),
      acceptPrice: (_token: string, _branch: string, id: string, body: Body) => accept(id, body),
      confirmPrices: (
        _token: string,
        _branch: string,
        _id: string,
        [line]: { price: number }[],
      ) => {
        kept.receipt = delivery({
          price: line?.price,
          flagged: false,
          accepted: { at: '2026-12-29T05:00:00Z', by: 'Sita' },
        });
        return Promise.resolve(kept.receipt);
      },
    },
  };
});
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
// jsdom has no ResizeObserver (the dialogs' scroll hints watch their size).
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const region = testBranch('ktm-thamel');
const show = (node: React.ReactNode, permissions = ['purchase.manage']) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider
          branch={
            {
              id: region.id,
              name: region.name,
              shortName: region.shortName,
              permissions,
              features: [],
            } as unknown as AdminBranch
          }
          region={region}
          canSwitch={false}
        >
          {node}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
const today = (
  <TodayTab
    onOpenOrder={() => {}}
    onReceive={() => {}}
    onOpenReceipt={() => {}}
    onSuppliers={() => {}}
    onPay={() => {}}
  />
);
const acceptButton = () => screen.findByRole('button', { name: 'Accept price of Paneer' });

beforeEach(() => {
  later += 60_000;
  waiting = false;
  kept = { receipt: delivery(), changes: [change()] };
  accept.mockReset().mockImplementation((_id, body) => {
    kept = body.accepted
      ? {
          receipt: delivery({
            flagged: false,
            accepted: { at: '2026-12-29T05:00:00Z', by: 'Sita' },
          }),
          changes: kept.changes.filter((c) => c.lineId !== body.lineId),
        }
      : { receipt: delivery(), changes: [change()] };
    return Promise.resolve(kept.receipt);
  });
});

describe('Prices to check', () => {
  it('accepts the price shown in one tap, and puts it back with Undo', async () => {
    show(today);
    fireEvent.click(await acceptButton());
    await waitFor(() => expect(screen.queryByText('Paneer')).not.toBeInTheDocument());
    expect(accept).toHaveBeenLastCalledWith('r1', { lineId: 'l1', price: 500, accepted: true });
    expect(await screen.findByText(/^Paneer: .*500.* accepted$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await acceptButton()).toBeInTheDocument();
    expect(accept).toHaveBeenLastCalledWith('r1', { lineId: 'l1', price: 500, accepted: false });
    expect(await screen.findByText('Paneer is back on Prices to check')).toBeInTheDocument();
  });

  it('leaves the next one, moved up under the finger, alone on a double tap', async () => {
    const butter = { receiptId: 'r2', lineId: 'l2', name: 'Butter', price: 1080 };
    kept.changes = [change(), change({ ...butter, expectedPrice: 900 })];
    show(today);
    fireEvent.click(await acceptButton());
    await waitFor(() => expect(screen.queryByText('Paneer')).not.toBeInTheDocument());
    const next = screen.getByRole('button', { name: 'Accept price of Butter' });
    fireEvent.click(next);
    expect(await screen.findByText(/^Paneer: .* accepted$/)).toBeInTheDocument();
    expect(accept).toHaveBeenCalledTimes(1);
    later += DOUBLE_TAP_MS;
    fireEvent.click(next);
    expect(await screen.findByText(/^Butter: .*1,080.* accepted$/)).toBeInTheDocument();
    expect(accept).toHaveBeenLastCalledWith('r2', { lineId: 'l2', price: 1080, accepted: true });
    expect(accept).toHaveBeenCalledTimes(2);
  });

  it('leaves a price nobody has typed yet to be confirmed', async () => {
    kept.changes = [
      change(),
      change({ lineId: 'l2', name: 'Milk', price: 90, flagged: false, pricePending: true }),
    ];
    show(today);
    expect(await acceptButton()).toBeInTheDocument();
    expect(screen.getByText('Milk')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Accept price/ })).toHaveLength(1);
  });

  it('says so when someone has just corrected it, and shows the new price', async () => {
    show(today);
    const button = await acceptButton();
    kept.changes = [change({ price: 550 })];
    accept.mockRejectedValueOnce(new ApiError(409, 'x', { error: 'price_changed' }));
    fireEvent.click(button);
    expect(
      await screen.findByText('This price has just been changed. Check it again.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/550.*expected/)).toBeInTheDocument();
  });

  it('has it on Deliveries too, where an accepted rise is still said', async () => {
    show(<ReceiptsTab today="2026-12-29" onOpen={() => {}} />);
    fireEvent.click(await acceptButton());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /^Accept price/ })).not.toBeInTheDocument(),
    );
    expect(await screen.findByText('Price went up')).toHaveAttribute('data-tone', 'info');
  });
});

describe('the delivery', () => {
  it('accepts it there, and then says by whom and what was expected', async () => {
    show(<ReceiptDialog id="r1" onClose={() => {}} />);
    fireEvent.click(await acceptButton());
    expect(
      await screen.findByText(/^Up from .*420.* · accepted by Sita, .*Dec/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accept price/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Above/)).not.toBeInTheDocument();
  });

  it('only shows it to staff who see prices but don’t buy', async () => {
    show(<ReceiptDialog id="r1" onClose={() => {}} />, ['purchase.approve']);
    expect(await screen.findByText(/^Above .*420/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Accept price/ })).not.toBeInTheDocument();
  });
});

describe('typing a price from the bill', () => {
  it('says how far above the expected one it is when checking a delivery’s prices', async () => {
    kept.receipt = delivery({ price: 420, flagged: false, pricePending: true });
    show(<ReceiptDialog id="r1" onClose={() => {}} />);
    const box = await screen.findByLabelText('Price per kg');
    const type = (value: string) => fireEvent.change(box, { target: { value } });
    expect(screen.queryByText(/above the expected/)).not.toBeInTheDocument();
    await waitFor(() => {
      type('450');
      type('500');
      expect(screen.getByText(/^19% above the expected .*420\.00\.$/)).toBeInTheDocument();
    });
    type('5000');
    expect(
      screen.getByText(/^1090% above the expected .*420\.00\. Check the number\.$/),
    ).toBeInTheDocument();
    type('450');
    expect(screen.queryByText(/above the expected/)).not.toBeInTheDocument();
  });

  it('says they’re saved and shows the delivery again, while the rest is still read', async () => {
    kept.receipt = delivery({ price: 420, flagged: false, pricePending: true });
    show(<ReceiptDialog id="r1" onClose={() => {}} />);
    const box = await screen.findByLabelText('Price per kg');
    await waitFor(() => {
      fireEvent.change(box, { target: { value: '500' } });
      expect(screen.getByText(/^19% above/)).toBeInTheDocument();
    });
    waiting = true;
    fireEvent.click(screen.getByRole('button', { name: 'Save prices' }));
    expect(await screen.findByText('Prices saved')).toBeInTheDocument();
    expect(await screen.findByText(/^Up from .*420.* · accepted by Sita/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Price per kg')).not.toBeInTheDocument();
  });

  it('says it while receiving', async () => {
    show(<ReceiveDialog orderId="o7" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Different' }));
    const box = within(screen.getByRole('dialog')).getByLabelText(/^Price on the bill/);
    fireEvent.change(box, { target: { value: '500' } });
    expect(screen.getByText(/^19% above the expected .*420\.00\.$/)).toBeInTheDocument();
    fireEvent.change(box, { target: { value: '430' } });
    expect(screen.queryByText(/above the expected/)).not.toBeInTheDocument();
  });
});
