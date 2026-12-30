import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OptionGroup } from '@/components/ui';
import { ApiTestProvider } from '../apiState';

/* A list with a limit: once it's reached, the rows left say how many, in the list's own words. */

const show = (value: string[], limitNote?: string) =>
  render(
    <ApiTestProvider>
      <OptionGroup
        type="checkbox"
        id="pick"
        title="Pick"
        max={1}
        limitNote={limitNote}
        value={value}
        onChange={() => undefined}
        choices={[
          { id: 'a', label: 'Home' },
          { id: 'b', label: 'Tables' },
        ]}
      />
    </ApiTestProvider>,
  );

describe('OptionGroup at its limit', () => {
  it('says add-ons for a dish', () => {
    show(['a']);
    expect(screen.getByRole('checkbox', { name: /^Tables/ })).toHaveTextContent('Up to 1 add-ons');
  });

  it('says the words it was given, on the unticked rows only', () => {
    show(['a'], 'Up to 1 pages');
    expect(screen.getByRole('checkbox', { name: /^Tables/ })).toHaveTextContent('Up to 1 pages');
    expect(screen.getByRole('checkbox', { name: 'Home' })).not.toHaveTextContent('Up to');
    expect(screen.queryByText(/add-ons/)).toBeNull();
  });

  it('says nothing below the limit', () => {
    show([], 'Up to 1 pages');
    expect(screen.queryByText(/Up to/)).toBeNull();
  });
});
