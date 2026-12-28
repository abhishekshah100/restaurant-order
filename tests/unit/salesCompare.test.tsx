import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import type { BranchSales, SalesFigures } from '@/api/contracts';
import { BranchComparison } from '@/components/admin/sales/BranchComparison';
import { useSpanBefore } from '@/components/admin/sales/useSpanBefore';
import { ApiTestProvider } from '../apiState';

/* Sales and Kitchen times: what today is compared with, in words, up to the same time of day. */

const figures = (netSales: number): SalesFigures => ({
  orders: 3,
  itemSales: netSales,
  discounts: 0,
  netSales,
  serviceCharge: 0,
  tax: 0,
  billed: netSales,
  averageBill: netSales / 3,
  refunds: 0,
});
const branch = (id: string, beforeUpTo?: string): BranchSales => ({
  id,
  name: id,
  shortName: id,
  country: 'NP',
  money: { locale: 'en-IN', localeFallback: null, code: 'NPR', symbol: 'Rs', minorUnit: 2 },
  totals: figures(600),
  before: figures(500),
  ...(beforeUpTo ? { beforeUpTo } : {}),
  topDish: null,
});

function Words() {
  const { previous, justBefore } = useSpanBefore();
  return (
    <ul>
      {[
        previous(1),
        previous(1, '14:00'),
        previous(7, '14:00'),
        justBefore(1, '00:05'),
        justBefore(7, '14:00'),
        justBefore(7),
      ].map((words) => (
        <li key={words}>{words}</li>
      ))}
    </ul>
  );
}

describe('what the figures are compared with', () => {
  it('says up to when while today runs, and nothing on finished days', async () => {
    const { findAllByRole } = render(
      <ApiTestProvider>
        <Words />
      </ApiTestProvider>,
    );
    expect((await findAllByRole('listitem')).map((li) => li.textContent)).toEqual([
      'the previous day',
      'the previous day, up to 2:00 PM',
      'the previous 7 days, up to 2:00 PM',
      'the day before, up to 12:05 AM',
      'the 7 days just before, the last one up to 2:00 PM',
      'the 7 days just before',
    ]);
  });

  it("names each branch's own time, side by side", async () => {
    const { findByText } = render(
      <ApiTestProvider>
        <BranchComparison
          currentId="Thamel"
          onOpen={() => {}}
          data={{
            from: '2026-12-28',
            to: '2026-12-28',
            previous: { from: '2026-12-27', to: '2026-12-27', upTo: '14:00' },
            branches: [branch('Thamel', '14:00'), branch('Indiranagar', '13:45'), branch('Old')],
            generatedAt: '2026-12-28T08:15:00Z',
          }}
        />
      </ApiTestProvider>,
    );
    expect(await findByText(/in the previous day, up to 2:00 PM$/)).toBeTruthy();
    expect(await findByText(/in the previous day, up to 1:45 PM$/)).toBeTruthy();
    expect(await findByText(/in the previous day$/)).toBeTruthy();
  });
});
