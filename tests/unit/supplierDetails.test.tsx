import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { SupplierDialog } from '@/components/admin/purchasing/SupplierDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Purchases › Suppliers › New supplier: the details are checked before saving, each wrong box
 * saying what it wants (the phone in the branch's own country code), and nothing is sent.
 */

const region = testBranch('ktm-thamel');
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['purchase.manage'],
} as unknown as AdminBranch;

// The dialog watches its size; jsdom has no ResizeObserver.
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

const renderNew = (onSaved = vi.fn()) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <SupplierDialog onSaved={onSaved} onClose={() => {}} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

describe('new supplier details', () => {
  it("says the phone is wrong, in the branch's country code, and saves nothing", async () => {
    const onSaved = vi.fn();
    const { findByLabelText, getByLabelText, getByRole, findByText, queryByText } =
      renderNew(onSaved);
    expect(await findByText('A local number is fine: we add +977.')).toBeTruthy();
    fireEvent.change(await findByLabelText(/Shop or company name/), {
      target: { value: 'Fresh Farm Dairy' },
    });
    fireEvent.change(getByLabelText(/Phone/), { target: { value: '98674' } });
    const message = 'Enter a valid phone number, such as +977 9812345678.';
    expect(queryByText(message)).toBeNull();
    fireEvent.click(getByRole('button', { name: /Save and add what they sell/ }));
    expect(await findByText(message)).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('opens More details to show a wrong email', async () => {
    const { findByLabelText, getByLabelText, getByRole, getByText, findByText } = renderNew();
    fireEvent.change(await findByLabelText(/Shop or company name/), {
      target: { value: 'Fresh Farm Dairy' },
    });
    fireEvent.click(getByText(/^More details/));
    fireEvent.change(getByLabelText(/Email/), { target: { value: 'rohit@' } });
    fireEvent.click(getByText(/^More details/));
    fireEvent.click(getByRole('button', { name: /Save and add what they sell/ }));
    expect(await findByText('Enter a valid email, such as name@shop.com.')).toBeTruthy();
  });
});
