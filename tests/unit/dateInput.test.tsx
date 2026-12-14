import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { DateInput } from '@/components/admin/DateInput';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { nepaliDayText } from '@/lib/nepaliCalendar';
import type { AdminBranch } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Staff date boxes: the plain date box on English-calendar branches; a Nepali month to pick from
 * where the branch shows BS (no English date beside it), the value still the English day.
 */

const base = testBranch('ktm-thamel');
const branch = { id: base.id, name: base.name, permissions: [] } as unknown as AdminBranch;

const wrap = (calendar: 'ad' | 'bs', value: string, onChange = vi.fn()) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={{ ...base, calendar }} canSwitch={false}>
        <DateInput id="day" label="Day" value={value} onChange={onChange} />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );

describe('DateInput', () => {
  it('is the plain date box on an English-calendar branch', async () => {
    const { findByLabelText } = wrap('ad', '2025-12-14');
    const box = (await findByLabelText('Day')) as HTMLInputElement;
    expect(box.type).toBe('date');
    expect(box.value).toBe('2025-12-14');
  });

  it('shows the Nepali day alone, and picks English days', async () => {
    const onChange = vi.fn();
    const { findByRole, queryByText, getByRole } = wrap('bs', '2025-12-14', onChange);
    const box = await findByRole('combobox', { name: 'Day' });
    expect(box.textContent).toContain(nepaliDayText('2025-12-14'));
    expect(queryByText(/Dec 2025/)).toBeNull();

    fireEvent.click(box);
    // The next day in the month grid: the value handed back is the English day.
    fireEvent.click(getByRole('grid').querySelector('[data-day="2025-12-15"]')!);
    expect(onChange).toHaveBeenCalledWith({ target: { value: '2025-12-15' } });
  });

  it('clears to no date', async () => {
    const onChange = vi.fn();
    const { findByRole } = wrap('bs', '2025-12-14', onChange);
    fireEvent.click(await findByRole('button', { name: 'Clear the date' }));
    expect(onChange).toHaveBeenCalledWith({ target: { value: '' } });
  });

  it('says to choose a date when there is none', async () => {
    const { findByRole } = wrap('bs', '');
    expect((await findByRole('combobox', { name: 'Day' })).textContent).toContain('Choose a date');
  });
});
