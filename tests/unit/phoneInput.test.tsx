import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PhoneInput } from '@/components/ui';
import { ApiTestProvider, testBranch } from '../apiState';

const rules = testBranch('ktm-thamel').mobile;

function ControlledPhoneInput() {
  const [phone, setPhone] = useState('9841234567');
  return (
    <PhoneInput
      id="phone-number"
      label="Mobile number"
      rules={rules}
      value={phone}
      showCountryCode={false}
      onChange={setPhone}
    />
  );
}

describe('PhoneInput', () => {
  it('keeps the caret beside the edited digit in a formatted number', async () => {
    const user = userEvent.setup();
    render(<ControlledPhoneInput />, { wrapper: ApiTestProvider });

    const input = screen.getByLabelText('Mobile number') as HTMLInputElement;
    input.focus();
    input.setSelectionRange(6, 7);
    await user.keyboard('9');

    expect(input).toHaveValue('984-1294567');
    expect(input.selectionStart).toBe(7);
  });
});
