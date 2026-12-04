import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { SettingsDialog } from '@/components/admin/purchasing/SettingsDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Purchases › Settings: choosing "Only big orders" needs an amount. Saving with the amount left
 * empty says so (it used to do nothing, with no message) and saves nothing.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['purchase.approve'],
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

const renderSettings = (onClose = vi.fn()) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <SettingsDialog settings={{ approvalLimit: null, priceAlert: 10 }} onClose={onClose} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

describe('purchasing settings: approval above an amount', () => {
  it('asks for the amount when saving with it empty, and stays open', async () => {
    const onClose = vi.fn();
    const { findByText, getByRole, queryByText } = renderSettings(onClose);
    fireEvent.click(await findByText('Only big orders'));
    // Empty, before saving: no error yet.
    expect(queryByText('Enter an amount above 0.')).toBeNull();
    fireEvent.click(getByRole('button', { name: /Save settings/ }));
    expect(await findByText('Enter an amount above 0.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
