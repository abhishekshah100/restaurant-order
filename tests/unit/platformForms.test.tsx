import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { ClientDetail, PackagePlan } from '@/api/contracts';
import { NewClientDialog } from '@/components/platform/NewClientDialog';
import { SuspendDialog } from '@/components/platform/SuspendDialog';
import { ToastProvider } from '@/context/ToastContext';
import { ApiTestProvider } from '../apiState';

/*
 * The platform console's forms: tapping Create or Suspend with something missing says what,
 * under each box, and sends nothing (they used to stay greyed out with no reason).
 */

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
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining('platform/clients'),
      expect.anything(),
    );
    fetchSpy.mockRestore();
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
