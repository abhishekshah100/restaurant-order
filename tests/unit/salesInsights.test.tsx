import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import {
  BusiestTimes,
  CancellationsCard,
  ProfitCard,
  StaffPerformance,
} from '@/components/admin/sales/SalesInsights';
import { ApiTestProvider } from '../apiState';

/*
 * The advanced sales report's insights as staff read them: each person's work with the guests'
 * own orders apart, the busiest weekday and hour named, cancellations by reason and who, and
 * profit per dish against the food-cost target.
 */

const amount = (value: number) => `₹${String(value)}`;
const orders = (count: number) => `${String(count)} orders`;
const wrap = (node: React.ReactNode) => render(<ApiTestProvider>{node}</ApiTestProvider>);

describe('sales insights', () => {
  it("lists each person's work, the guests' own orders last", async () => {
    const { findByText, getAllByRole } = wrap(
      <StaffPerformance
        amount={amount}
        staff={[
          {
            id: null,
            ordersTaken: 2,
            sales: 400,
            payments: 0,
            collected: 0,
            tips: 0,
            discounts: 0,
            refunds: 0,
            refunded: 0,
            cancellations: 0,
            cancelledValue: 0,
          },
          {
            id: 's1',
            name: 'Asha',
            ordersTaken: 3,
            sales: 900,
            payments: 2,
            collected: 800,
            tips: 20,
            discounts: 50,
            refunds: 1,
            refunded: 30,
            cancellations: 1,
            cancelledValue: 120,
          },
        ]}
      />,
    );
    await findByText('Asha');
    const people = getAllByRole('listitem');
    expect(people[0]?.textContent).toContain('Asha');
    expect(people[0]?.textContent).toContain('₹300'); // average bill 900 / 3
    expect(people[1]?.textContent).toContain('Guests (QR / online)');
  });

  it('names the busiest weekday and hour, and a square opens its numbers', async () => {
    const { findByText, getByRole, getByText } = wrap(
      <BusiestTimes
        amount={amount}
        orders={orders}
        heatmap={[
          { weekday: 5, hour: 19, orders: 4, netSales: 1600 },
          { weekday: 1, hour: 12, orders: 1, netSales: 200 },
        ]}
      />,
    );
    await findByText('Busiest: Friday, 7–8 PM');
    fireEvent.click(getByRole('button', { name: /Monday, 12–1 PM/ }));
    expect(getByText('Monday, 12–1 PM: 1 orders · ₹200')).toBeTruthy();
  });

  it('shows cancellations by reason and who, and what ran out', async () => {
    const { findByText, getByText } = wrap(
      <CancellationsCard
        amount={amount}
        data={{
          count: 2,
          value: 300,
          byReason: [
            { reason: 'outOfStock', count: 1, value: 200 },
            { reason: 'guest', count: 1, value: 100 },
          ],
          byWho: [
            { who: 'staff', name: 'Asha', count: 1, value: 200 },
            { who: 'guest', count: 1, value: 100 },
          ],
          outOfStock: [{ name: 'Momo', quantity: 2, value: 300 }],
        }}
      />,
    );
    await findByText('2 cancelled · ₹300 of dishes');
    expect(getByText('Out of stock')).toBeTruthy();
    expect(getByText('Guest cancelled')).toBeTruthy();
    expect(getByText('The guest')).toBeTruthy();
    expect(getByText('Momo')).toBeTruthy();
  });

  it('shows food cost against the target and dishes by margin', async () => {
    const { findByText, getByText, getByRole } = wrap(
      <ProfitCard
        amount={amount}
        data={{
          sales: 1000,
          foodCost: 400,
          margin: 600,
          foodCostBp: 4000,
          targetBp: 3500,
          uncosted: 0,
          wastage: 0,
          dishes: [
            {
              name: 'Momo',
              quantity: 2,
              costedQuantity: 2,
              sales: 600,
              foodCost: 150,
              margin: 450,
              marginBp: 7500,
            },
            {
              name: 'Pizza',
              quantity: 1,
              costedQuantity: 1,
              sales: 400,
              foodCost: 250,
              margin: 150,
              marginBp: 3750,
            },
          ],
          noRecipe: [{ name: 'Tea', quantity: 5 }],
        }}
      />,
    );
    await findByText('40%');
    expect(getByText(/Above your target/)).toBeTruthy();
    expect(getByText('Tea')).toBeTruthy();
    // Lowest margin first on a tap.
    fireEvent.click(getByRole('radio', { name: 'Lowest margin' }));
    const names = [...document.querySelectorAll('li')].map((li) => li.textContent ?? '');
    expect(names.findIndex((n) => n.includes('Pizza'))).toBeLessThan(
      names.findIndex((n) => n.includes('Momo')),
    );
  });
});
