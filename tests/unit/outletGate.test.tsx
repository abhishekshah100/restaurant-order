import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { DehydratedState } from '@tanstack/react-query';
import type { ContentMap } from '@/api/queries';
import {
  createApiState,
  readApiJson,
  seedGuestSession,
  testBranches,
  testRestaurant,
} from '../apiState';

/** The page open (a menu page unless a test says otherwise). */
const nav = vi.hoisted(() => ({ pathname: '/menu/' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  nav.pathname = '/menu/';
});

/*
 * A reload of a guest page shows a loader until the guest's own outlet is read in this visit:
 * never another outlet's dishes (the default branch's) nor the mock data built into the page.
 * One site serves every restaurant: the start screen lists only the guest's restaurant's
 * outlets, and with no restaurant known it asks for the table's QR code.
 */

const { defaultBranchId } = testRestaurant();
const home = readApiJson<ContentMap['home']>('content/home');
const otherBranch = testBranches().find((b) => b.id !== defaultBranchId);
if (!otherBranch) throw new Error('expected a second branch in the dummy JSON');

/** The page's cache with a branch's menu left out (not read yet) or out of date (built in). */
function pageState(branchId: string, menu: 'missing' | 'builtIn'): DehydratedState {
  const state = createApiState();
  const isMenu = (key: readonly unknown[]) =>
    key[0] === 'branches' && key[1] === branchId && key[2] === 'menu';
  return {
    ...state,
    queries:
      menu === 'missing'
        ? state.queries.filter((q) => !isMenu(q.queryKey))
        : state.queries.map((q) =>
            isMenu(q.queryKey) ? { ...q, state: { ...q.state, dataUpdatedAt: 0 } } : q,
          ),
  };
}

/**
 * Opens the menu page; `drawn` lists the branch each drawing of it stood on. The session is read
 * once per page load, so each gets fresh modules.
 */
async function openMenu(state: DehydratedState) {
  vi.resetModules();
  const [{ useBranch, useMenu }, { AppProviders }, { GuestProviders }] = await Promise.all([
    import('@/api/hooks'),
    import('@/context/AppProviders'),
    import('@/context/GuestProviders'),
  ]);
  const drawn: string[] = [];
  function MenuPage() {
    const { id } = useBranch();
    const { dishes } = useMenu();
    drawn.push(id);
    return <p>{`${dishes.length} dishes at ${id}`}</p>;
  }
  render(
    <AppProviders state={state}>
      <GuestProviders>
        <MenuPage />
      </GuestProviders>
    </AppProviders>,
  );
  return drawn;
}

/** The page's cache with another restaurant owning `branchId` (one site, several clients). */
function twoRestaurants(branchId: string): DehydratedState {
  const state = createApiState();
  return {
    ...state,
    queries: state.queries.map((q) =>
      q.queryKey.length === 1 && q.queryKey[0] === 'branches'
        ? {
            ...q,
            state: {
              ...q.state,
              data: (q.state.data as { id: string }[]).map((b) =>
                b.id === branchId ? { ...b, restaurantId: 'another-client' } : b,
              ),
            },
          }
        : q,
    ),
  };
}

/** Opens the start screen (fresh modules: the session is read once per page load). */
async function openStartScreen(state: DehydratedState) {
  nav.pathname = '/start/';
  vi.resetModules();
  const [{ AppProviders }, { GuestProviders }, { StartView }] = await Promise.all([
    import('@/context/AppProviders'),
    import('@/context/GuestProviders'),
    import('@/components/start/StartView'),
  ]);
  const Page = ({ children }: { children: ReactNode }) => (
    <AppProviders state={state}>
      <GuestProviders>{children}</GuestProviders>
    </AppProviders>
  );
  render(
    <Page>
      <StartView />
    </Page>,
  );
}

describe('OutletGate', () => {
  it("shows a loader, never the default branch's dishes, until the guest's outlet is read", async () => {
    seedGuestSession({ branchId: otherBranch.id });
    const drawn = await openMenu(pageState(otherBranch.id, 'missing'));
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(drawn).toEqual([]);

    expect(await screen.findByText(new RegExp(`dishes at ${otherBranch.id}$`))).toBeVisible();
    expect(new Set(drawn)).toEqual(new Set([otherBranch.id]));
  });

  it("doesn't count the menu built into the page: it waits for this visit's read", async () => {
    seedGuestSession();
    const drawn = await openMenu(pageState(defaultBranchId, 'builtIn'));
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(drawn).toEqual([]);

    expect(await screen.findByText(new RegExp(`dishes at ${defaultBranchId}$`))).toBeVisible();
  });

  it("lists only the guest's restaurant's outlets on the start screen", async () => {
    seedGuestSession();
    await openStartScreen(twoRestaurants(otherBranch.id));
    const own = testBranches().find((b) => b.id === defaultBranchId);
    const list = await screen.findByRole('radiogroup', { name: home.start.outletsLabel });
    const outlets = within(list).getAllByRole('radio');
    expect(outlets).toHaveLength(1);
    expect(outlets[0]).toHaveTextContent(own?.name ?? '');
    expect(screen.queryByText(otherBranch.name)).toBeNull();
    // Its restaurant's tagline under the brand (from the branch, not the mock brand).
    expect(screen.getByText(own?.tagline ?? '-')).toBeInTheDocument();
  });

  it('asks for the QR code, naming no restaurant, when none is known', async () => {
    // No session, no link, no earlier visit on this device.
    await openStartScreen(createApiState());
    expect(await screen.findByText('Scan the QR code on your table')).toBeVisible();
    for (const { tagline } of testBranches()) {
      if (tagline) expect(screen.queryByText(tagline)).toBeNull();
    }
    for (const branch of testBranches()) {
      expect(screen.queryByText(branch.name)).toBeNull();
    }
  });
});
