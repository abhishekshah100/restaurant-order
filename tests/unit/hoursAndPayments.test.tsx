import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { BranchSettingsResponse, UpdateBranchSettingsRequest } from '@/api/contracts';
import { OpeningHoursEditor } from '@/components/admin/settings/hours/OpeningHoursEditor';
import { PaymentMethodsEditor } from '@/components/admin/settings/payments/PaymentMethodsEditor';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { PaymentMethodId, Session, Weekday } from '@/types/branch';
import { WEEKDAYS } from '@/types/branch';
import { ApiTestProvider, testBranch, testBranchSettings } from '../apiState';

/*
 * The two long pages of Settings made short: the same hours every day, and a switch per way to
 * pay. What's sent on Save is each day's sessions and each screen's list, as before.
 */

let current: BranchSettingsResponse;
const watching = new Set<() => void>();
/** Save: what was sent, as the server then answers; the page's own answer comes first, as live. */
const save = vi.fn(
  ({ body }: { body: UpdateBranchSettingsRequest }, { onSuccess }: { onSuccess: () => void }) => {
    onSuccess();
    current = { ...current, settings: { ...current.settings, ...structuredClone(body) } };
    watching.forEach((changed) => changed());
  },
);
vi.mock('@/api/hooks', async (original) => {
  const { useSyncExternalStore } = await import('react');
  const watch = (changed: () => void) => {
    watching.add(changed);
    return () => watching.delete(changed);
  };
  return {
    ...(await original<object>()),
    useBranchSettings: () => ({ data: useSyncExternalStore(watch, () => current) }),
  };
});
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useUpdateBranchSettings: () => ({ mutate: save, isPending: false }),
}));

beforeEach(() => {
  save.mockClear();
});

async function open(page: React.ReactNode, title: string, branchId = 'ktm-thamel') {
  const region = testBranch(branchId);
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {page}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
  await screen.findByRole('heading', { name: title, level: 1 });
}
const toggle = (name: string | RegExp) => screen.getByRole('switch', { name });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const bar = () => screen.queryByRole('region', { name: 'Unsaved changes' });
const sent = () => save.mock.calls.at(-1)![0].body;

describe('Opening hours', () => {
  beforeEach(async () => {
    current = await testBranchSettings('ktm-thamel');
  });
  const show = () => open(<OpeningHoursEditor />, 'Opening hours');
  const type = (label: string, value: string, at = 0) =>
    fireEvent.change(screen.getAllByLabelText(label)[at]!, { target: { value } });
  const day = (name: string) => screen.getByRole('button', { name });
  const all = (sessions: Session[], but: Partial<Record<Weekday, Session[]>> = {}) => ({
    ...Object.fromEntries(WEEKDAYS.map((d) => [d, sessions])),
    ...but,
  });
  const TEN_TO_TEN = [{ opens: '10:00', closes: '22:00' }];

  it('are two boxes for every open day', async () => {
    await show();
    expect(toggle('Same hours every day')).toBeChecked();
    expect(screen.getAllByLabelText('Opens')).toHaveLength(1);
    expect(screen.queryByLabelText('Name (optional)')).toBeNull();
    type('Closes', '23:30');
    press('Save changes');
    expect(sent()).toEqual({
      hours: { ...current.settings.hours, days: all([{ opens: '10:00', closes: '23:30' }]) },
    });
    expect(bar()).toBeNull();
    expect(toggle('Same hours every day')).toBeChecked();
  });

  it('close a day with a tap, and open it again with the hours the others have', async () => {
    await show();
    expect(day('Saturday')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(day('Saturday'));
    fireEvent.click(day('Sunday'));
    type('Opens', '09:00');
    fireEvent.click(day('Sunday'));
    press('Save changes');
    const nine = [{ opens: '09:00', closes: '22:00' }];
    expect(sent().hours?.days).toEqual(all(nine, { sat: [] }));
    expect(day('Saturday')).toHaveAttribute('aria-pressed', 'false');
  });

  it('need one open day, and take the saved hours back with the first one', async () => {
    await show();
    WEEKDAYS.forEach((_, i) => fireEvent.click(within(week()).getAllByRole('button')[i]!));
    expect(screen.queryByLabelText('Opens')).toBeNull();
    expect(bar()).toHaveTextContent('Open the branch on at least one day.');
    fireEvent.click(day('Monday'));
    expect(screen.getByLabelText('Opens')).toHaveValue('10:00');
    expect(bar()).not.toHaveTextContent('at least one day');
  });
  const week = () => screen.getByRole('group', { name: 'Open on' });

  it('can have a second session, both then named', async () => {
    await show();
    press('Add a second session (lunch and dinner)');
    expect(screen.getAllByLabelText('Name (optional)')).toHaveLength(2);
    expect(bar()).toHaveTextContent("Sessions can't overlap");
    type('Closes', '15:00');
    type('Name (optional)', 'Dinner', 1);
    press('Save changes');
    expect(sent().hours?.days.wed).toEqual([
      { opens: '10:00', closes: '15:00' },
      { opens: '19:00', closes: '23:00', label: 'Dinner' },
    ]);
    // Back to one: its name goes with it, or stays to be changed.
    press("Remove every day's session 1");
    expect(screen.getByLabelText('Name (optional)')).toHaveValue('Dinner');
    type('Name (optional)', '');
    expect(screen.getByLabelText('Name (optional)')).toHaveValue('');
  });

  it('can be set for each day on its own, which changes nothing until a day is', async () => {
    await show();
    fireEvent.click(toggle('Same hours every day'));
    expect(screen.getAllByLabelText('Opens')).toHaveLength(7);
    expect(bar()).toBeNull();
    type('Closes', '23:00', 4);
    press('Save changes');
    expect(sent().hours?.days).toEqual(
      all(TEN_TO_TEN, { fri: [{ opens: '10:00', closes: '23:00' }] }),
    );
    // Saved with a day that differs: each day stays on its own.
    expect(toggle('Same hours every day')).not.toBeChecked();
    expect(screen.getAllByLabelText('Opens')).toHaveLength(7);
  });

  it('go back to one time when changes are discarded', async () => {
    await show();
    fireEvent.click(toggle('Same hours every day'));
    type('Closes', '23:00', 4);
    press('Discard');
    expect(toggle('Same hours every day')).toBeChecked();
    expect(screen.getByLabelText('Closes')).toHaveValue('22:00');
  });

  describe('with days that differ', () => {
    beforeEach(() => {
      current.settings.hours.days.mon = [];
      current.settings.hours.days.fri = [{ opens: '10:00', closes: '23:00' }];
    });

    it('open with each day on its own', async () => {
      await show();
      expect(toggle('Same hours every day')).not.toBeChecked();
      expect(toggle('Open on Monday')).not.toBeChecked();
      expect(screen.getAllByLabelText('Closes')[3]).toHaveValue('23:00');
    });

    it('take the first open day’s when made the same, saying so, and give each its own back', async () => {
      await show();
      fireEvent.click(toggle('Same hours every day'));
      expect(screen.getByText(/^Every open day now has Tuesday's hours/)).toBeVisible();
      expect(day('Monday')).toHaveAttribute('aria-pressed', 'false');
      expect(bar()).not.toBeNull();
      fireEvent.click(toggle('Same hours every day'));
      expect(screen.getAllByLabelText('Closes')[3]).toHaveValue('23:00');
      expect(bar()).toBeNull();
      fireEvent.click(toggle('Same hours every day'));
      press('Save changes');
      expect(sent().hours?.days).toEqual(all(TEN_TO_TEN, { mon: [] }));
      expect(toggle('Same hours every day')).toBeChecked();
      expect(screen.queryByText(/^Every open day now has/)).toBeNull();
    });

    it('never turn into one time while a day is being typed in', async () => {
      await show();
      type('Closes', '22:00', 3);
      expect(screen.getAllByLabelText('Closes')).toHaveLength(6);
      press('Save changes');
      expect(toggle('Same hours every day')).toBeChecked();
    });

    it('can still take one day’s hours for all seven', async () => {
      await show();
      press("Use Tuesday's sessions every day");
      expect(screen.getAllByLabelText('Closes')).toHaveLength(7);
      press('Save changes');
      expect(sent().hours?.days).toEqual(all(TEN_TO_TEN));
    });
  });

  it('keep takeaway’s own hours in their part, set once too', async () => {
    await show();
    const part = () => screen.getByRole('button', { name: /^Takeaway and delivery hours/ });
    expect(part()).toHaveTextContent('Same as opening hours');
    fireEvent.click(part());
    const takeaway = toggle(/^Takeaway: Same as opening hours/);
    fireEvent.click(takeaway);
    expect(part()).toHaveTextContent('Takeaway: own hours');
    type('Closes', '20:00', 1);
    press('Save changes');
    expect(sent().hours).toEqual({
      ...current.settings.hours,
      days: all(TEN_TO_TEN),
      takeaway: all([{ opens: '10:00', closes: '20:00' }]),
      delivery: null,
    });
  });

  it('open that part by itself with a mistake in it', async () => {
    const short = [{ opens: '18:00', closes: '18:30' }];
    current.settings.hours.delivery = all(short) as typeof current.settings.hours.days;
    await show();
    expect(screen.getByRole('button', { name: /^Takeaway and delivery hours/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('count the special dates, added with one tap', async () => {
    await show();
    expect(screen.getByText('Holidays and festivals · none added')).toBeVisible();
    // Once the branch's date is known.
    await waitFor(() => expect(day('Add special date')).toBeEnabled());
    press('Add special date');
    expect(screen.getByText('Holidays and festivals · 1 added')).toBeVisible();
    type('Name (optional)', 'Dashain');
    fireEvent.click(toggle('Open on Dashain'));
    press('Save changes');
    expect(sent().hours?.specialDays).toMatchObject([{ label: 'Dashain', sessions: TEN_TO_TEN }]);
  });
});

describe('Ways to pay', () => {
  beforeEach(async () => {
    current = await testBranchSettings('ktm-thamel');
  });
  const show = (branchId?: string) => open(<PaymentMethodsEditor />, 'Ways to pay', branchId);
  /** What the row says under the way's name. */
  const says = (name: string) => screen.getByRole('switch', { name }).parentElement!;
  const without = (methods: PaymentMethodId[], id: PaymentMethodId) =>
    methods.filter((m) => m !== id);

  it('are one switch each, saying where they’re on', async () => {
    await show();
    expect(screen.getAllByRole('switch').map((s) => s.id)).toEqual([
      'pay-esewa',
      'pay-khalti',
      'pay-fonepay',
      'pay-card',
      'pay-cash',
    ]);
    expect(says('Debit or credit card')).toHaveTextContent('Everywhere');
    expect(says('Cash')).toHaveTextContent('Counter, table, pickup and delivery');
    expect(bar()).toBeNull();
  });

  it('go off every screen with one tap, and nothing else changes', async () => {
    const { payments } = structuredClone(current.settings);
    await show();
    fireEvent.click(toggle('Khalti'));
    expect(says('Khalti')).toHaveTextContent('Off');
    press('Save changes');
    const channel = (id: 'checkout' | 'bill' | 'takeaway' | 'delivery') => ({
      ...payments[id],
      methods: without(payments[id].methods, 'khalti'),
    });
    expect(sent()).toEqual({
      payments: {
        checkout: channel('checkout'),
        bill: channel('bill'),
        takeaway: channel('takeaway'),
        delivery: channel('delivery'),
        atTable: payments.atTable.filter((m) => m !== 'khalti'),
      },
    });
  });

  it('say which screens a way is missing on, and when saving would put it there', async () => {
    const { payments } = current.settings;
    payments.delivery.methods = without(payments.delivery.methods, 'card');
    payments.takeaway.methods = without(payments.takeaway.methods, 'card');
    payments.bill.methods = without(payments.bill.methods, 'khalti');
    payments.atTable = ['cash', 'fonepay'];
    payments.checkout.methods = without(payments.checkout.methods, 'esewa');
    payments.bill.methods = without(payments.bill.methods, 'esewa');
    payments.takeaway.methods = without(payments.takeaway.methods, 'esewa');
    await show();
    expect(says('Khalti')).toHaveTextContent('Not on Pay my bill or the printed bill');
    expect(says('eSewa')).toHaveTextContent('Only on delivery');
    expect(says('Debit or credit card')).toHaveTextContent(
      'Only on dine-in checkout and Pay my bill',
    );
    expect(screen.queryByText(/^Saving puts/)).toBeNull();

    fireEvent.click(toggle('Khalti'));
    fireEvent.click(toggle('Khalti'));
    expect(says('Khalti')).toHaveTextContent('Everywhere');
    expect(screen.getByText(/^Saving puts Khalti on every screen/)).toHaveTextContent(
      'use “Choose for each screen” below',
    );
  });

  it('count only the ways to order that are on', async () => {
    current.settings.services.delivery = false;
    const { delivery } = current.settings.payments;
    delivery.methods = without(delivery.methods, 'card');
    await show();
    expect(says('Debit or credit card')).toHaveTextContent('Everywhere');
    expect(says('Cash')).toHaveTextContent(/Counter, table and pickup$/);
  });

  it('say whether a way paid by scanning has its QR code', async () => {
    const image = { src: '/qr.png', width: 300, height: 300 };
    current.settings.paymentQrs = [{ method: 'esewa', image, note: '' }];
    current.settings.payments.atTable = ['esewa', 'khalti', 'cash'];
    await show();
    expect(says('eSewa')).toHaveTextContent('Everywhere · QR code added');
    expect(screen.getByRole('link', { name: 'Add QR code for Khalti' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/settings\/payment-qr\/?$/),
    );
    // Not taken at the table yet: nothing for staff to show, nor to add before it's saved.
    expect(says('Fonepay')).toHaveTextContent('Not on the printed bill');
    fireEvent.click(toggle('Fonepay'));
    fireEvent.click(toggle('Fonepay'));
    expect(screen.queryByRole('link', { name: 'Add QR code for Fonepay' })).toBeNull();
  });

  it('take the Fonepay code for the wallets that scan it', async () => {
    const image = { src: '/qr.png', width: 300, height: 300 };
    current.settings.paymentQrs = [{ method: 'fonepay', image, note: '' }];
    await show();
    expect(says('Khalti')).toHaveTextContent('Everywhere · uses the Fonepay QR code');
    expect(says('Fonepay')).toHaveTextContent('Everywhere · QR code added');
  });

  it('name the screen left without any, and wait for one before saving', async () => {
    await show();
    for (const name of ['eSewa', 'Khalti', 'Fonepay', 'Debit or credit card']) {
      fireEvent.click(toggle(name));
    }
    expect(screen.getByText(/^Pay my bill only takes online ways to pay/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    // The switches say it all: the long lists stay a tap away.
    expect(part()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle('Cash'));
    expect(
      screen.getByText("There's no way to pay on dine-in, takeaway and delivery. Switch one on."),
    ).toBeVisible();
    fireEvent.click(toggle('eSewa'));
    expect(screen.queryByText(/Switch one on\.$/)).toBeNull();
    expect(screen.getByText(/^Without it, guests pay online when they order/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });
  const part = () => screen.getByRole('button', { name: /^Choose for each screen/ });

  it('can still be chosen screen by screen', async () => {
    await show();
    expect(part()).toHaveTextContent('A different list for dine-in, takeaway or delivery');
    fireEvent.click(part());
    const takeaway = screen.getByRole('group', { name: 'Takeaway' });
    fireEvent.click(within(takeaway).getByRole('checkbox', { name: /^eSewa/ }));
    fireEvent.click(within(takeaway).getByRole('button', { name: 'Mark Khalti as fastest' }));
    expect(says('eSewa')).toHaveTextContent('Not on takeaway');
    press('Save changes');
    expect(sent().payments?.takeaway.recommended).toBe('khalti');
    expect(sent().payments?.takeaway.methods).not.toContain('esewa');
    expect(sent().payments?.delivery.methods).toContain('esewa');
  });

  it('open the lists by themselves for what only they can put right', async () => {
    current.settings.payments.checkout.recommended = 'upi';
    await show();
    expect(part()).toHaveAttribute('aria-expanded', 'true');
  });

  it('name where India’s are for: online when ordering, UPI and card for the bill', async () => {
    current = await testBranchSettings('blr-indiranagar');
    await show('blr-indiranagar');
    expect(says('Pay online now')).toHaveTextContent('Dine-in checkout, takeaway and delivery');
    expect(says('UPI')).toHaveTextContent('Pay my bill and the printed bill');
    expect(says('Debit or credit card')).toHaveTextContent('Pay my bill and the printed bill');
    expect(says('Cash')).toHaveTextContent('Counter, table, pickup and delivery');
  });
});
