import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AdminHome } from '@/components/admin/home/AdminHome';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch, StaffPermission } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * An owner's home: the money first, and Shift in, My rota and My shift only while they work
 * shifts. Everyone else's home stays as it was.
 */

let shift: unknown = null;
let rota: { shifts: unknown[]; timeOff: unknown[]; swaps: unknown[] };

vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useBranchService: () => ({ data: { counts: {} } }),
  useCurrentShift: () => ({ data: shift }),
  useMyRota: () => ({ data: rota }),
}));
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ replace: () => undefined }),
}));
// The home's parts have their own tests: here only which show, and in what order.
function part(name: string) {
  return function Part() {
    return <div data-testid="part">{name}</div>;
  };
}
vi.mock('@/components/admin/home/ServiceCounters', () => ({ ServiceCounters: part('counts') }));
vi.mock('@/components/admin/home/ServiceQueue', () => ({ ServiceQueue: part('queue') }));
vi.mock('@/components/admin/home/FloorGlance', () => ({ FloorGlance: part('floor') }));
vi.mock('@/components/admin/home/TakenToday', () => ({ TakenToday: part('money') }));
vi.mock('@/components/admin/home/SoldOutTonight', () => ({ SoldOutTonight: () => null }));
vi.mock('@/components/admin/home/SetupChecklist', () => ({ SetupChecklist: () => null }));
vi.mock('@/components/admin/home/ShiftControl', () => ({ ShiftControl: part('shift in') }));
vi.mock('@/components/admin/home/MyRota', () => ({ MyRota: part('my rota') }));
vi.mock('@/components/admin/home/MyShift', () => ({ MyShift: part('my shift') }));

const STAFF: StaffPermission[] = ['orders.take', 'payments.collect', 'reports.view'];
const home = (permissions: StaffPermission[]) => {
  const region = testBranch();
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions,
    features: ['shifts'],
  } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <AdminHome />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
  return screen.getAllByTestId('part').map((e) => e.textContent);
};
const CALM = ['money', 'counts', 'queue', 'floor'];
const WORKING = ['shift in', ...CALM, 'my rota', 'my shift'];

beforeEach(() => {
  shift = null;
  rota = { shifts: [], timeOff: [], swaps: [] };
});

describe('the home', () => {
  it('gives an owner the money first, without shift parts', () => {
    expect(home([...STAFF, 'staff.manage'])).toEqual(CALM);
  });

  it('keeps an owner’s shift parts while they are on shift, so they can shift out', () => {
    shift = { startedAt: new Date().toISOString() };
    expect(home([...STAFF, 'staff.manage'])).toEqual(WORKING);
  });

  it.each(['shifts', 'timeOff', 'swaps'] as const)(
    'keeps an owner’s shift parts when their rota has %s',
    (key) => {
      rota[key] = [{}];
      expect(home([...STAFF, 'staff.manage'])).toEqual(WORKING);
    },
  );

  it('stays as it was for other staff', () => {
    expect(home(STAFF)).toEqual([
      'shift in',
      'counts',
      'queue',
      'floor',
      'money',
      'my rota',
      'my shift',
    ]);
  });

  it('shows no money to an owner who may not see it', () => {
    expect(home(['staff.manage'])).toEqual(['counts', 'queue', 'floor']);
  });
});
