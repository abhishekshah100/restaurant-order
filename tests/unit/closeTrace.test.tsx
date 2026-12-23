import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { AuditEvent } from '@/api/contracts';
import { useAuditText } from '@/components/admin/audit/useAuditText';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/* Audit M17 (ADR-108): a refused closing count, as the audit log words it. */

describe('a closing count that differed', () => {
  it('says the drawer was counted wrong, with what was expected and typed', () => {
    const region = testBranch();
    const branch = {
      id: region.id,
      name: region.name,
      shortName: region.shortName,
      permissions: ['audit.view'],
    } as unknown as AdminBranch;
    const { result } = renderHook(() => useAuditText(), {
      wrapper: ({ children }) => (
        <ApiTestProvider>
          <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
            {children}
          </AdminWorkspaceProvider>
        </ApiTestProvider>
      ),
    });
    const event: AuditEvent = {
      id: 'e1',
      at: '2026-12-23T12:00:00Z',
      by: { id: 's1', name: 'Waiter', roles: ['Waiter'] },
      action: 'cash.countDiffered',
      target: { type: 'cashSession', id: 'c1' },
      details: { number: 4, expected: 1000, counted: 990, difference: -10 },
    };
    expect(result.current(event)).toMatchObject({
      title: 'Counted the cash drawer wrong at closing (not closed)',
      detail: 'Expected ₹1,000 · counted ₹990 · difference −₹10',
    });
  });
});
