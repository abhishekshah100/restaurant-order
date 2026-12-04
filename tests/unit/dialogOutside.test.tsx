import { beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { Dialog } from '@/components/ui';
import { ApiTestProvider } from '../apiState';

/*
 * A tap outside a dialog (on the dimmed page) closes it, but not a form's (one with a field to
 * type in): only its close button does. A search box alone doesn't make a form; closeOnOutside
 * overrides either way.
 */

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

const renderDialog = (closeOnOutside?: boolean, field?: 'text' | 'search' | 'textarea') => {
  const onClose = vi.fn();
  render(
    <ApiTestProvider>
      <Dialog open onClose={onClose} title="Booking" closeOnOutside={closeOnOutside}>
        <p>Form</p>
        {field === 'textarea' ? (
          <textarea aria-label="Note" />
        ) : (
          field && <input type={field} aria-label="Field" />
        )}
      </Dialog>
    </ApiTestProvider>,
  );
  const scrim = document.querySelector('[aria-hidden="true"]:not([role])') as HTMLElement;
  return { onClose, scrim };
};

describe('Dialog closeOnOutside', () => {
  it('closes on a tap outside by default', () => {
    const { onClose, scrim } = renderDialog();
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open on a tap outside when asked, but the close button still closes it', () => {
    const { onClose, scrim } = renderDialog(false);
    fireEvent.click(scrim);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(document.querySelector('button[aria-label]') as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open on a tap outside when it holds a field to type in', () => {
    for (const field of ['text', 'textarea'] as const) {
      const { onClose, scrim } = renderDialog(undefined, field);
      fireEvent.click(scrim);
      expect(onClose).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it('still closes on a tap outside with only a search box', () => {
    const { onClose, scrim } = renderDialog(undefined, 'search');
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes a form on a tap outside when told to', () => {
    const { onClose, scrim } = renderDialog(true, 'text');
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
