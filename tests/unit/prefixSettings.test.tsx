import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { ApiResponse } from '@/api/client';
import type { AdminSignInResponse, BranchSettingsResponse } from '@/api/contracts';
import { DEMO_ADMIN } from '@/api/mock/demoAdmin';
import { BranchDetailsEditor } from '@/components/admin/settings/details/BranchDetailsEditor';
import { TaxEditor } from '@/components/admin/settings/tax/TaxEditor';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { TakenPrefix } from '@/types/branchSettings';
import { ApiTestProvider, createTestServer, testBranch } from '../apiState';

/*
 * Settings › Branch details and Tax, as the server sends them (with the order and invoice
 * prefixes, and the ones the restaurant's other branches use): a prefix another branch has is
 * named under its box and in the save bar, and Save waits (audit M14, ADR-097).
 */

let current: BranchSettingsResponse;
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useBranchSettings: () => ({ data: current }),
}));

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

const thamel: TakenPrefix = {
  branch: 'Thamel',
  removed: false,
  orderPrefix: 'THA',
  invoicePrefix: 'KTM',
};

/** Udyog Vihar's settings as the server sends them: orders UDY, no invoice prefix of its own. */
async function serverSettings(taken: TakenPrefix[]): Promise<BranchSettingsResponse> {
  const server = createTestServer();
  const call = (method: 'GET' | 'POST', path: string, body?: unknown, headers = {}) =>
    server({ method, path, body, headers }) as Promise<ApiResponse>;
  const signIn = await call('POST', 'admin/sessions', {
    identity: DEMO_ADMIN.email,
    password: DEMO_ADMIN.password,
  });
  const token = (signIn.body as AdminSignInResponse).token;
  const demo = (
    await call('GET', 'admin/branches/blr-indiranagar/settings', undefined, {
      authorization: `Bearer ${token}`,
    })
  ).body as BranchSettingsResponse;
  return {
    settings: {
      ...demo.settings,
      details: { ...demo.settings.details, orderPrefix: 'UDY', orderStart: 1 },
      tax: { ...demo.settings.tax, taxId: '29ABCDE1234F1Z5', legalName: '', invoicePrefix: '' },
    },
    choices: { ...demo.choices, takenPrefixes: taken },
  };
}

const region = testBranch('blr-indiranagar');
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['settings.manage'],
} as unknown as AdminBranch;

const renderPage = (page: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {page}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('order prefix (Settings › Branch details)', () => {
  it("names the branch that has it, and Save waits; the branch's own is fine", async () => {
    current = await serverSettings([thamel]);
    const page = renderPage(<BranchDetailsEditor />);
    const box = page.getByLabelText('Prefix');
    fireEvent.change(box, { target: { value: 'tha' } });
    const message = 'THA is already used by Thamel. Choose another.';
    // Under the box and in the save bar.
    expect(page.getAllByText(message)).toHaveLength(2);
    expect(page.getByRole('button', { name: /Save changes/ }).hasAttribute('disabled')).toBe(true);
    // KTM is on Thamel's invoices, and this branch's invoices use its order prefix.
    fireEvent.change(box, { target: { value: 'KTM' } });
    expect(page.getAllByText('KTM is already used by Thamel. Choose another.')).toHaveLength(2);
    fireEvent.change(box, { target: { value: 'UDYV' } });
    expect(page.queryByText(/is already used by/)).toBeNull();
  });

  it('counts a removed branch, without its name', async () => {
    current = await serverSettings([{ ...thamel, removed: true }]);
    const page = renderPage(<BranchDetailsEditor />);
    fireEvent.change(page.getByLabelText('Prefix'), { target: { value: 'THA' } });
    expect(
      page.getAllByText('THA is already used by a removed branch. Choose another.'),
    ).toHaveLength(2);
  });
});

describe('invoice prefix (Settings › Tax)', () => {
  it('names the branch whose invoices start the same, and Save waits', async () => {
    current = await serverSettings([thamel]);
    const page = renderPage(<TaxEditor />);
    const box = page.getByLabelText(/Invoice number prefix/);
    fireEvent.change(box, { target: { value: 'ktm' } });
    const message =
      'Invoices would start with KTM, which is already used by Thamel. Choose another invoice prefix.';
    expect(page.getAllByText(message)).toHaveLength(2);
    expect(page.getByRole('button', { name: /Save changes/ }).hasAttribute('disabled')).toBe(true);
    // KTMC would be Thamel's credit notes' (KTMC/…).
    fireEvent.change(box, { target: { value: 'KTMC' } });
    expect(
      page.getAllByText(
        'Invoices would start with KTMC, which is already used by Thamel. Choose another invoice prefix.',
      ),
    ).toHaveLength(2);
    // THA is only on Thamel's order codes: this branch's invoices may start with it.
    fireEvent.change(box, { target: { value: 'THA' } });
    expect(page.queryByText(/is already used by/)).toBeNull();
    expect(page.getByRole('button', { name: /Save changes/ }).hasAttribute('disabled')).toBe(false);
  });
});
