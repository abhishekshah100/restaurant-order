import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { BranchSettingsResponse } from '@/api/contracts';
import { BranchDetailsEditor } from '@/components/admin/settings/details/BranchDetailsEditor';
import { HelpPageEditor } from '@/components/admin/settings/help/HelpPageEditor';
import { OpeningHoursEditor } from '@/components/admin/settings/hours/OpeningHoursEditor';
import { PaymentMethodsEditor } from '@/components/admin/settings/payments/PaymentMethodsEditor';
import { ServicesEditor } from '@/components/admin/settings/services/ServicesEditor';
import { AskedPart } from '@/components/admin/settings/shared/AskedPart';
import { SettingsFold, SettingsFolds } from '@/components/admin/settings/shared/SettingsFold';
import { TaxEditor } from '@/components/admin/settings/tax/TaxEditor';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { SettingsSectionId } from '@/lib/adminSettings';
import { findableSettings } from '@/lib/findSettings';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch, testBranchSettings } from '../apiState';

/*
 * The parts of a settings page folded away: opened with a tap, by a link that asks for them, or
 * by themselves when they hold a mistake; what was typed stays. Every part Find a setting links
 * to is on its page.
 */

let current: BranchSettingsResponse;
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useBranchSettings: () => ({ data: current }),
}));
beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
beforeEach(() => window.history.replaceState(null, '', '/admin/dashboard/settings/tax/'));

const ask = (part: string) => window.history.pushState(null, '', `?at=${part}`);

describe('a folded part', () => {
  const fold = (hold = false) => (
    <AskedPart>
      <SettingsFolds>
        <SettingsFold id="region" title="Region" value="Nepal · NPR" hold={hold}>
          <input aria-label="Currency" defaultValue="NPR" />
        </SettingsFold>
        <SettingsFold id="tagline" title="Tagline" value="None">
          <input aria-label="Line" />
        </SettingsFold>
      </SettingsFolds>
    </AskedPart>
  );
  const head = () => screen.getByRole('button', { name: /^Region/ });
  const isOpen = () => head().getAttribute('aria-expanded') === 'true';

  it('says what it is set to, and opens and closes with a tap, keeping what was typed', () => {
    render(fold());
    expect(head()).toHaveTextContent('Nepal · NPR');
    expect(screen.getByLabelText('Currency')).not.toBeVisible();
    fireEvent.click(head());
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'USD' } });
    fireEvent.click(head());
    expect(screen.getByLabelText('Currency')).not.toBeVisible();
    fireEvent.click(head());
    expect(screen.getByLabelText('Currency')).toHaveValue('USD');
  });

  it('opens by itself with a mistake, stays open with it, and after', () => {
    const { rerender } = render(fold());
    expect(isOpen()).toBe(false);
    rerender(fold(true));
    expect(isOpen()).toBe(true);
    fireEvent.click(head());
    expect(isOpen()).toBe(true);
    rerender(fold(false));
    expect(isOpen()).toBe(true);
    fireEvent.click(head());
    expect(isOpen()).toBe(false);
  });

  it('opens when a link asks for it, with the focus on it, once', async () => {
    ask('region');
    render(fold());
    expect(isOpen()).toBe(true);
    expect(head()).toHaveFocus();
    expect(screen.getByRole('button', { name: /^Tagline/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await waitFor(() => expect(window.location.search).toBe(''));
    // Closed, then asked for again from the search box.
    fireEvent.click(head());
    expect(isOpen()).toBe(false);
    ask('region');
    await waitFor(() => expect(isOpen()).toBe(true));
  });
});

const region = testBranch('ktm-thamel');
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
} as unknown as AdminBranch;
const inShell = (page: React.ReactNode) => (
  <ApiTestProvider>
    <ToastProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {page}
      </AdminWorkspaceProvider>
    </ToastProvider>
  </ApiTestProvider>
);

/** The branch's settings with what only the server sends. */
async function serverSettings(): Promise<BranchSettingsResponse> {
  const demo = await testBranchSettings('ktm-thamel');
  return {
    ...demo,
    settings: {
      ...demo.settings,
      details: { ...demo.settings.details, orderPrefix: 'THA', orderStart: 1 },
      tax: { ...demo.settings.tax, enabled: true, taxId: '601234567', legalName: '' },
    },
  };
}

describe('the parts Find a setting links to', () => {
  beforeEach(async () => {
    current = await serverSettings();
  });

  const PAGES: Partial<Record<SettingsSectionId, () => React.ReactNode>> = {
    details: BranchDetailsEditor,
    help: HelpPageEditor,
    hours: OpeningHoursEditor,
    services: ServicesEditor,
    payments: PaymentMethodsEditor,
    tax: TaxEditor,
  };
  const everything = () => true;
  const parts = findableSettings(everything, () => false, true, everything).flatMap((s) => {
    const { pathname, searchParams } = new URL(s.href, 'http://app.test');
    const at = searchParams.get('at');
    return at ? [{ path: pathname, at }] : [];
  });
  const PATHS: Record<string, SettingsSectionId> = {
    branch: 'details',
    'help-page': 'help',
    hours: 'hours',
    services: 'services',
    payments: 'payments',
    tax: 'tax',
  };

  it.each(parts)('$at is on $path', async ({ path, at }) => {
    const page = PAGES[PATHS[path.split('/').filter(Boolean).at(-1)!]!];
    expect(page, `a page to look for ${at} on`).toBeDefined();
    const Page = page!;
    ask(at);
    render(inShell(<Page />));
    await waitFor(() => expect(document.activeElement?.id).toBe(at));
  });
});

describe('the pages, everyday things first', () => {
  beforeEach(async () => {
    current = await serverSettings();
  });
  const show = async (page: React.ReactNode, title: string) => {
    render(inShell(page));
    await screen.findByRole('heading', { name: title, level: 1 });
  };
  const part = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

  it('keep the tagline, order numbers and region of Branch details a tap away', async () => {
    await show(<BranchDetailsEditor />, 'Branch details');
    expect(screen.getByLabelText('Address')).toBeVisible();
    expect(screen.getByLabelText('Country')).not.toBeVisible();
    fireEvent.click(part('Country, time and currency'));
    expect(screen.getByLabelText('Country')).toBeVisible();
  });

  it('show a wrong invoice prefix even in a part that was closed', async () => {
    current.settings.tax.invoicePrefix = 'TOOLONG1';
    await show(<TaxEditor />, 'Tax & service charge');
    expect(screen.getByText('Use 1 to 5 capital letters, e.g. OLV')).toBeVisible();
    expect(part('Discounts and rounding')).toHaveAttribute('aria-expanded', 'false');
  });
});
