import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/react';
import type { ClientDetail, NewClientRequest, PackagePlan } from '@/api/contracts';
import { NewClientDialog } from '@/components/platform/NewClientDialog';
import { SuspendDialog } from '@/components/platform/SuspendDialog';
import { ToastProvider } from '@/context/ToastContext';
import { ApiTestProvider } from '../apiState';

/*
 * The platform console's forms: tapping Create or Suspend with something missing says what,
 * under each box, and sends nothing (they used to stay greyed out with no reason).
 */

// New clients asked for: what Create sends.
const created: NewClientRequest[] = [];
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useCreatePlatformClient: () => ({
    isPending: false,
    mutateAsync: (body: NewClientRequest) => {
      created.push(body);
      return new Promise(() => {});
    },
  }),
}));

// The dialogs watch their size; jsdom has no ResizeObserver.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const wrap = (children: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <ToastProvider>{children}</ToastProvider>
    </ApiTestProvider>,
  );

describe('platform › new client', () => {
  it('says what is missing or wrong under each box, and sends nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const packages = [{ code: 'basic', name: 'Basic', hidden: false }] as unknown as PackagePlan[];
    const { findByRole, findByText, getByLabelText, queryByText } = wrap(
      <NewClientDialog
        platformKey="key"
        by="Asha"
        packages={packages}
        onClose={() => {}}
        onOpen={() => {}}
      />,
    );
    expect(queryByText("Enter the restaurant's name.")).toBeNull();
    fireEvent.change(getByLabelText(/Owner's email/), { target: { value: 'owner@' } });
    fireEvent.change(getByLabelText(/Owner's password/), { target: { value: 'short' } });
    fireEvent.click(await findByRole('button', { name: /Create client/ }));
    expect(await findByText("Enter the restaurant's name.")).toBeTruthy();
    expect(await findByText('Enter the city.')).toBeTruthy();
    expect(await findByText('Enter the address.')).toBeTruthy();
    expect(await findByText("Enter the owner's name.")).toBeTruthy();
    expect(
      await findByText('Enter the mobile number: 6 to 15 digits, without the country code.'),
    ).toBeTruthy();
    expect(
      await findByText('Enter a valid email, such as name@shop.com, or leave it empty.'),
    ).toBeTruthy();
    expect(await findByText('Use 8 or more characters, or leave it empty.')).toBeTruthy();
    // VAT is asked, never assumed (audit H4).
    expect(await findByText('Choose whether the business is registered for VAT.')).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('platform/clients'),
      expect.anything(),
    );
    expect(created).toEqual([]);
    fetchSpy.mockRestore();
  });

  it('needs the number and registered name when registered for VAT, and sends the answer', async () => {
    created.length = 0;
    const packages = [{ code: 'basic', name: 'Basic', hidden: false }] as unknown as PackagePlan[];
    const view = wrap(
      <NewClientDialog
        platformKey="key"
        by="Asha"
        packages={packages}
        onClose={() => {}}
        onOpen={() => {}}
      />,
    );
    const type = (label: RegExp, value: string) =>
      fireEvent.change(view.getByLabelText(label), { target: { value } });
    type(/Restaurant name/, 'Momo House');
    type(/^City/, 'Pokhara');
    type(/^Address/, 'Lakeside');
    type(/Owner's name/, 'Gita');
    type(/Owner's mobile number/, '9812345678');
    const create = () => fireEvent.click(view.getByRole('button', { name: /Create client/ }));

    fireEvent.click(view.getByRole('radio', { name: 'Yes: charge VAT on bills' }));
    type(/PAN \/ VAT number/, '29ABCDE1234F1Z5');
    create();
    expect(
      await view.findByText('Enter the registration number, as it is written on the certificate.'),
    ).toBeTruthy();
    expect(view.getByText('Enter the registered business name.')).toBeTruthy();
    expect(created).toEqual([]);

    type(/PAN \/ VAT number/, '6012 34567');
    type(/Registered business name/, 'Momo House Pvt Ltd');
    create();
    await waitFor(() => expect(created).toHaveLength(1));
    // Nepal's usual 10% service charge, unless changed.
    expect(created[0]).toMatchObject({
      tax: { registered: true, taxId: '601234567', legalName: 'Momo House Pvt Ltd' },
      serviceChargeBp: 1000,
    });

    // Not registered: no number asked; no service charge in India unless one is typed.
    fireEvent.click(view.getByRole('button', { name: 'India' }));
    fireEvent.click(view.getByRole('radio', { name: 'No: plain bills, no GST' }));
    expect(view.queryByLabelText(/GSTIN/)).toBeNull();
    create();
    await waitFor(() => expect(created).toHaveLength(2));
    expect(created[1]).toMatchObject({ tax: { registered: false }, serviceChargeBp: null });
  });
});

describe('platform › suspend', () => {
  it('asks for the reason before suspending', async () => {
    const client = { id: 'c1', name: 'Hill Top Cafe', suspension: null } as unknown as ClientDetail;
    const { findByRole, findByText } = wrap(
      <SuspendDialog platformKey="key" by="Asha" client={client} onClose={() => {}} />,
    );
    fireEvent.click(await findByRole('button', { name: /Suspend now/i }));
    expect(await findByText("Write why. It goes in the client's history.")).toBeTruthy();
  });
});
