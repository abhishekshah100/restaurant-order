import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Select } from '@/components/ui';
import { ApiTestProvider } from '../apiState';

/* A long list's search box: typing keeps the options containing it; Enter picks the first. */

function Picker({ searchable = true }: { searchable?: boolean }) {
  const [value, setValue] = useState('');
  return (
    <Select
      id="item"
      label="Item"
      searchable={searchable}
      value={value}
      onChange={(event) => setValue(event.target.value)}
    >
      <option value="" disabled>
        Choose…
      </option>
      <option value="onion">Onion</option>
      <option value="paneer">Paneer</option>
      <option value="pepper">Black pepper</option>
    </Select>
  );
}

describe('Select search', () => {
  it('keeps the options containing what is typed, and Enter picks the first', async () => {
    const user = userEvent.setup();
    render(<Picker />, { wrapper: ApiTestProvider });
    await user.click(screen.getByRole('combobox', { name: 'Item' }));
    const box = screen.getByRole('searchbox', { name: 'Type to search' });
    expect(box).toHaveFocus();

    await user.keyboard('pep');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Black pepper']);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox', { name: 'Item' })).toHaveTextContent('Black pepper');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('says when nothing matches, and Esc closes the list only', async () => {
    const user = userEvent.setup();
    render(<Picker />, { wrapper: ApiTestProvider });
    await user.click(screen.getByRole('combobox', { name: 'Item' }));
    await user.keyboard('zzz');
    expect(screen.getByText('Nothing matches')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Item' })).toHaveFocus();
  });

  it('has no search box unless asked', async () => {
    const user = userEvent.setup();
    render(<Picker searchable={false} />, { wrapper: ApiTestProvider });
    await user.click(screen.getByRole('combobox', { name: 'Item' }));
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });
});
