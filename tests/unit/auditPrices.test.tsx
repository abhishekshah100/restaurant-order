import { expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { AuditEvent } from '@/api/contracts';
import { useAuditText } from '@/components/admin/audit/useAuditText';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/* Price changes in the activity log: every size that changed is named, not just the cheapest. */

vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  permissions: [],
  features: [],
} as unknown as AdminBranch;
const read = (action: AuditEvent['action'], details: Record<string, unknown>) => {
  const { result } = renderHook(() => useAuditText(), {
    wrapper: ({ children }) => (
      <ApiTestProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {children}
        </AdminWorkspaceProvider>
      </ApiTestProvider>
    ),
  });
  return result.current({ id: '1', at: '2026-12-29T06:00:00Z', by: null, action, details });
};
const sizes = (half: number, full: number) => ({
  price: Math.min(half, full),
  sizes: [
    { name: 'Half', price: half },
    { name: 'Full', price: full },
  ],
});

it('names the size when one changed', () => {
  const details = { dish: 'Paneer Tikka', before: sizes(329, 549), after: sizes(329, 579) };
  expect(read('menu.priceChanged', details).title).toBe(
    'Changed the price of Paneer Tikka, Full: ₹549 → ₹579',
  );
});

it('lists the sizes when several changed', () => {
  const details = { dish: 'Paneer Tikka', before: sizes(329, 549), after: sizes(345.5, 579) };
  const text = read('menu.priceChanged', details);
  expect(text.title).toBe('Changed the prices of Paneer Tikka');
  expect(text.changes).toEqual([
    { label: 'Half', before: '₹329', after: '₹345.50' },
    { label: 'Full', before: '₹549', after: '₹579' },
  ]);
});

it('reads a dish with one price as before, and one given sizes by its cheapest', () => {
  expect(
    read('menu.priceChanged', { dish: 'Dal', before: { price: 299 }, after: { price: 349 } }).title,
  ).toBe('Changed the price of Dal: ₹299 → ₹349');
  expect(
    read('menu.priceChanged', { dish: 'Dal', before: { price: 299 }, after: sizes(199, 299) })
      .title,
  ).toBe('Changed the price of Dal: ₹299 → ₹199');
});

it('says how many changed together, and each one', () => {
  const text = read('menu.pricesChanged', {
    count: 2,
    changes: [
      { dish: 'Dal', before: 299, after: 315 },
      { dish: 'Paneer Tikka', size: 'Full', before: 549, after: 579 },
    ],
  });
  expect(text).toEqual({
    title: 'Changed 2 prices',
    changes: [
      { label: 'Dal', before: '₹299', after: '₹315' },
      { label: 'Paneer Tikka, Full', before: '₹549', after: '₹579' },
    ],
  });
});
