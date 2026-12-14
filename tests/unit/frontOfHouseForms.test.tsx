import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import type { CashMovement } from '@/api/contracts';
import { ApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { createTranslator } from '@/api/translator';
import { CashMoveDialog } from '@/components/admin/cash/CashMoveDialog';
import { ReverseMoveDialog } from '@/components/admin/cash/ReverseMoveDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import common from '../../public/api/content/common.json';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Front-of-house forms: Save stays tappable and, with something missing, says what under the box
 * (nothing is sent); a refused or unanswered save says why in plain words.
 */

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['cash.manage'],
} as unknown as AdminBranch;

// The dialogs watch their size; jsdom has no ResizeObserver.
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

const inWorkspace = (ui: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {ui}
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

describe('cash taken out of the drawer', () => {
  it('says the amount and the reason are missing, and sends nothing', async () => {
    const onClose = vi.fn();
    const { findByRole, findByText, queryByText } = inWorkspace(
      <CashMoveDialog kind="out" onClose={onClose} />,
    );
    const save = await findByRole('button', { name: /^Take out/ });
    expect(save).toHaveProperty('disabled', false);
    expect(queryByText('Enter an amount above 0.')).toBeNull();
    fireEvent.click(save);
    expect(await findByText('Enter an amount above 0.')).toBeTruthy();
    expect(await findByText('Pick what it is for.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('reversing a cash entry', () => {
  it('asks why before reversing', async () => {
    const movement: CashMovement = {
      id: 'm1',
      kind: 'out',
      amount: 500,
      reason: 'supplies',
      at: '2026-12-02T05:00:00Z',
    };
    const onClose = vi.fn();
    const { findByRole, findByText } = inWorkspace(
      <ReverseMoveDialog movement={movement} onClose={onClose} />,
    );
    fireEvent.click(await findByRole('button', { name: /^Reverse / }));
    expect(await findByText('Write why this entry is wrong.')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('the words for a failed save', () => {
  const t = createTranslator(common);
  it('says the details are wrong when the API refuses them', () => {
    const refused = new ApiError(400, 'x', { error: 'invalid_request' });
    expect(failedMessage(t, refused, 'Could not save.')).toBe(
      'Some details are not right. Check what you typed and try again.',
    );
    expect(failedMessage(t, refused, 'Could not save.', true)).toBe(
      'Some details are not right. Check the boxes marked in red.',
    );
  });
  it('says to check the connection with no answer, else keeps the form’s own words', () => {
    expect(failedMessage(t, new ApiError(0, 'x'), 'Could not save.')).toBe(
      "We couldn't reach the restaurant. Check your connection and try again.",
    );
    expect(
      failedMessage(t, new ApiError(409, 'x', { error: 'conflict' } as never), 'Could not save.'),
    ).toBe('Could not save.');
  });
  it('words the refusals any form can meet', () => {
    const refusal = (status: number, error: string) =>
      failedMessage(t, new ApiError(status, 'x', { error } as never), 'Could not save.');
    expect(refusal(403, 'forbidden')).toBe(
      "You don't have permission to do this. Ask the owner or a manager.",
    );
    expect(refusal(403, 'feature_disabled')).toBe("This isn't part of your package.");
    expect(refusal(404, 'not_found')).toContain('removed or changed');
    expect(refusal(429, 'rate_limited')).toContain('Wait a moment');
    expect(refusal(500, 'internal_error')).toBe(
      'Something went wrong on our side. Try again in a minute.',
    );
  });
});
