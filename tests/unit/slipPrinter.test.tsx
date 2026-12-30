import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useSlipPrinter } from '@/components/kitchen/board/useSlipPrinter';
import type { KotSlip } from '@/lib/kitchenBoard';
import { testSlip } from '@/lib/ticketPrinting';
import type { TicketPrinting } from '@/types/order';

/* Station slips printed on this device: by themselves (claimed first) or with a tap (noted). */

const claim = vi.fn();
vi.mock('@/api/mutations', () => ({ useClaimTickets: () => ({ mutateAsync: claim }) }));
vi.mock('@/components/admin/shell/AdminWorkspace', () => ({
  useAdminWorkspace: () => ({ branch: { id: 'thamel' } }),
}));
const paper = vi.fn();
vi.mock('@/components/kitchen/board/KotPrint', () => ({
  useKotPrint: () => ({ print: paper, sheet: null }),
}));

const version = '2026-12-30T13:00:00.000Z';

const slip = (round: number, printing?: TicketPrinting): KotSlip => {
  const base = testSlip(version, '');
  return {
    ...base,
    ticket: {
      ...base.ticket,
      orderId: 'A105',
      round,
      ...(printing ? { printing: { [base.station]: printing } } : {}),
    },
  };
};

const printer = () =>
  renderHook(() =>
    useSlipPrinter(
      () => undefined,
      () => ({ title: 'Kitchen order' }),
    ),
  ).result.current;

beforeEach(() => {
  claim.mockReset().mockResolvedValue({ granted: [] });
  paper.mockReset();
});

describe('a slip printed with a tap', () => {
  it('prints at once, and tells the server of those never printed', () => {
    const slips = [
      slip(1, { version, printed: version }),
      slip(2, { version, printed: null, byHand: true }),
      slip(3, { version, printed: null }),
      slip(4),
    ];
    const { print } = printer();
    act(() => print(slips));
    expect(paper).toHaveBeenCalledExactlyOnceWith(slips);
    expect(claim).toHaveBeenCalledExactlyOnceWith({
      branchId: 'thamel',
      slips: [{ order: 'A105', round: 3, station: 'kitchen', version }],
      byHand: true,
    });
  });

  it('asks the server nothing when every slip has been printed, or without a backend', () => {
    const { print } = printer();
    act(() => print([slip(1, { version, printed: version }), slip(2)]));
    expect(paper).toHaveBeenCalledOnce();
    expect(claim).not.toHaveBeenCalled();
  });

  it('prints all the same when the server can’t be told', async () => {
    claim.mockRejectedValue(new Error('offline'));
    const { print } = printer();
    await act(async () => {
      print([slip(1, { version, printed: null })]);
      await Promise.resolve();
    });
    expect(paper).toHaveBeenCalledOnce();
  });
});

describe('a slip this device prints by itself', () => {
  it('is claimed first, and prints only if it is this device’s', async () => {
    const [mine, theirs] = [
      slip(1, { version, printed: null }),
      slip(2, { version, printed: null }),
    ];
    claim.mockResolvedValue({ granted: [{ order: 'A105', round: 1, station: 'kitchen' }] });
    const { printClaimed } = printer();
    await act(async () => {
      await printClaimed([mine, theirs]);
    });
    expect(claim).toHaveBeenCalledExactlyOnceWith({
      branchId: 'thamel',
      slips: [
        { order: 'A105', round: 1, station: 'kitchen', version },
        { order: 'A105', round: 2, station: 'kitchen', version },
      ],
    });
    expect(paper).toHaveBeenCalledExactlyOnceWith([mine]);
  });
});
