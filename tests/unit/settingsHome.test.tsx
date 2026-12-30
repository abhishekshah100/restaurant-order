import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { BranchSettingsResponse } from '@/api/contracts';
import { SettingsFrame } from '@/components/admin/settings/SettingsFrame';
import { SettingsHome } from '@/components/admin/settings/SettingsHome';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch, StaffPermission } from '@/types/admin';
import { ApiTestProvider, testBranch, testBranchSettings } from '../apiState';

/*
 * Settings: a row per section with what it's set to now, what to put right first until it is,
 * and Find a setting in their place while something is typed.
 */

const push = vi.fn();
let path = '/admin/dashboard/settings/';
let current: BranchSettingsResponse | undefined;
const read: Record<string, unknown> = {};
const answer = (name: string) => (id: string | undefined) => ({ data: id && read[name] });

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => path,
}));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useBranchSettings: (id: string | undefined) => ({ data: id && current }),
  useFloorLayout: () => ({ data: read.layout }),
  useAdminBranches: () => ({ data: read.branches }),
  useAdminOffers: (id: string | undefined) => answer('offers')(id),
  useAdminPromoCodes: (id: string | undefined) => answer('codes')(id),
  useAdminStaff: (id: string | undefined) => answer('staff')(id),
  useFeatures: () => ({ data: undefined }),
}));

// The tabs watch their size; jsdom has no ResizeObserver.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const OWNER: StaffPermission[] = [
  'tables.manage',
  'staff.manage',
  'branch.settings.manage',
  'branches.manage',
];
const region = testBranch('ktm-thamel');
const inShell = (permissions: StaffPermission[], page: React.ReactNode) => (
  <ApiTestProvider>
    <AdminWorkspaceProvider
      branch={
        {
          id: region.id,
          name: region.name,
          shortName: region.shortName,
          permissions,
          plan: { name: 'Everything included' },
        } as unknown as AdminBranch
      }
      region={region}
      canSwitch={false}
    >
      {page}
    </AdminWorkspaceProvider>
  </ApiTestProvider>
);
const open = async (permissions = OWNER) => {
  render(inShell(permissions, <SettingsHome />));
  await screen.findByRole('heading', { name: 'Settings', level: 1 });
};
const row = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) });
const find = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find a setting' }), {
    target: { value },
  });
const toFix = () => screen.queryByRole('region', { name: 'Needs your attention' });

const offer = (name: string, active = true) => ({
  name,
  active,
  days: [],
  from: '16:00',
  to: '19:00',
});

beforeEach(async () => {
  push.mockReset();
  path = '/admin/dashboard/settings/';
  const demo = await testBranchSettings('ktm-thamel');
  current = {
    ...demo,
    settings: {
      ...demo.settings,
      tax: { ...demo.settings.tax, enabled: true, taxId: '', serviceChargeBp: 1000 },
      paymentQrs: [],
    },
  };
  read.layout = {
    floors: [
      {
        id: 'g',
        name: 'Ground',
        tables: [
          { number: 1, seats: 4 },
          { number: 2, seats: 2 },
        ],
      },
      { id: 't', name: 'Terrace', tables: [{ number: 3, seats: 6 }] },
    ],
  };
  read.branches = [{ id: 'a' }, { id: 'b' }];
  read.offers = [offer('Happy hour'), offer('Old one', false)];
  read.codes = [{ code: 'MOMO', active: true, uses: 0 }];
  read.staff = { staff: Array.from({ length: 7 }), roles: Array.from({ length: 5 }), removed: [] };
});

describe('the sections', () => {
  it('say what each is set to now', async () => {
    await open();
    expect(screen.getByText('Thamel')).toBeVisible();
    expect(row('Restaurant info')).toHaveTextContent('Thamel, Kathmandu · Wi-Fi, FAQs, privacy');
    // Today's hours and the offers running go by the clock, read once the page is up.
    await waitFor(() =>
      expect(row('Opening hours')).toHaveTextContent(/Open 7 days · (today \d|closed today)/),
    );
    expect(row('Tables & kitchen')).toHaveTextContent('2 areas · 3 tables · 12 seats');
    expect(row('Ways to order')).toHaveTextContent('Dine-in · Takeaway · Delivery');
    expect(row('Bills & payments')).toHaveTextContent(
      /\d ways to pay · VAT \(?13%\)? · service charge 10%/,
    );
    // The only offer still running, by its name; the paused one isn't counted.
    expect(row('Offers')).toHaveTextContent('Happy hour · 1 promo code');
    expect(row('Staff & roles')).toHaveTextContent('7 people · 5 roles');
    expect(row('Branches & plan')).toHaveTextContent('2 branches · Everything included');
    expect(screen.getAllByRole('listitem').filter((li) => !toFix()?.contains(li))).toHaveLength(8);
  });

  it('say what they are for until that is read, and when nothing is on', async () => {
    current = undefined;
    read.staff = undefined;
    read.offers = [offer('Old one', false)];
    read.codes = [];
    await open();
    expect(row('Bills & payments')).toHaveTextContent('Ways to pay, tax and service charge');
    expect(row('Staff & roles')).toHaveTextContent('Your team and what each role can do');
    expect(row('Offers')).toHaveTextContent('Happy hours, discounts and promo codes');
    expect(toFix()).toBeNull();
  });

  it('are only those the person may open', async () => {
    await open(['tables.manage']);
    expect(row('Tables & kitchen')).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('what to put right first', () => {
  it('is the missing tax number and payment QR codes, each opening where it’s done', async () => {
    await open();
    const panel = within(toFix()!);
    expect(panel.getByText('VAT number is missing')).toBeVisible();
    expect(panel.getByRole('link', { name: 'Add it: VAT number is missing' })).toHaveAttribute(
      'href',
      expect.stringMatching(/settings\/tax\/?\?at=tax-id$/),
    );
    expect(panel.getByText(/^Guests can.t scan to pay by .+ or .+\.$/)).toBeVisible();
    expect(panel.getByRole('link', { name: 'Add them: No payment QR codes' })).toHaveAttribute(
      'href',
      expect.stringMatching(/settings\/payment-qr\/?$/),
    );
  });

  it('is gone once done, one by one', async () => {
    current!.settings.tax.taxId = '601234567';
    await open();
    expect(within(toFix()!).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('VAT number is missing')).toBeNull();
  });

  it('is not there with nothing to do', async () => {
    current!.settings.tax.enabled = false;
    current!.settings.payments.atTable = ['cash', 'card'];
    await open();
    expect(toFix()).toBeNull();
  });
});

describe('Find a setting', () => {
  it('shows what was found in place of the sections, and Enter opens the first', async () => {
    await open();
    find('service charge');
    const link = screen.getByRole('link', { name: /^Service charge/ });
    expect(link).toHaveTextContent('Settings › Bills & payments');
    expect(link).toHaveAttribute('href', expect.stringMatching(/tax\/?\?at=service-charge$/));
    expect(screen.queryByRole('link', { name: /^Restaurant info/ })).toBeNull();
    expect(toFix()).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/setting(s)? found/);
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/tax\/?\?at=service-charge$/));
  });

  it('says so when nothing was found, and comes back when cleared', async () => {
    await open();
    find('zebra');
    expect(screen.getByText('No setting found for “zebra”. Try another word.')).toBeVisible();
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(row('Restaurant info')).toBeVisible();
    // One letter isn't looked for yet.
    find('t');
    expect(row('Restaurant info')).toBeVisible();
  });

  it('finds more than five', async () => {
    await open();
    find('order');
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(5);
  });
});

describe('the frame', () => {
  const frame = async (at: string, permissions = OWNER) => {
    path = at;
    render(inShell(permissions, <SettingsFrame>the page</SettingsFrame>));
    await screen.findByText('the page');
  };

  it('has no menu beside the overview, which is the menu', async () => {
    await frame('/admin/dashboard/settings/');
    expect(screen.queryByRole('navigation', { hidden: true })).toBeNull();
  });

  it('has the sections beside an open page, and its section’s pages as tabs', async () => {
    await frame('/admin/dashboard/settings/tax/');
    // (Not shown below 1024px, where the back arrow leads to the overview.)
    const menu = screen.getByLabelText('Settings');
    expect(menu.querySelectorAll('li')).toHaveLength(8);
    expect(menu.querySelector('[aria-current="page"]')).toHaveTextContent('Bills & payments');
    const tabs = screen.getByRole('navigation', { name: 'Pages in this section' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['Ways to pay', 'Tax & service charge', 'QR codes', 'Proof photos']);
  });

  it('has no tabs on a section of one page', async () => {
    await frame('/admin/dashboard/settings/hours/');
    expect(screen.queryByRole('navigation', { name: 'Pages in this section' })).toBeNull();
  });
});
