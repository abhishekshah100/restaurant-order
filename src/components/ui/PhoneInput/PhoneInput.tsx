'use client';

import { useLayoutEffect, useRef, type ChangeEvent, type ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { cx } from '@/lib/cx';
import { formatMobile, mobileDigits, mobileInputLength } from '@/lib/phone';
import type { MobileRules } from '@/types/branch';
import { Icon } from '../Icon';
import { Field, describedBy } from '../Input/Field';
import inputStyles from '../Input/Input.module.css';
import styles from './PhoneInput.module.css';

export interface PhoneInputProps {
  id: string;
  label?: ReactNode;
  /** The branch's mobile-number rules (useRegion().mobile): dial code, length, grouping. */
  rules: MobileRules;
  /** Raw digits, at most `rules.length`. */
  value: string;
  required?: boolean;
  onChange: (digits: string) => void;
  onBlur?: () => void;
  hint?: ReactNode;
  error?: ReactNode;
  /** Show the fixed dial-code box ("+977"). */
  showCountryCode?: boolean;
  /** Show a phone icon inside the field. */
  withIcon?: boolean;
}

/** A national mobile number. Stores digits only, shows them grouped ("98765 43210", "984-1234567"). */
export function PhoneInput({
  id,
  label,
  rules,
  value,
  required = false,
  onChange,
  onBlur,
  hint,
  error,
  showCountryCode = true,
  withIcon,
}: PhoneInputProps) {
  const t = useContent('common');
  const inputRef = useRef<HTMLInputElement>(null);
  const caretRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const caret = caretRef.current;
    caretRef.current = null;

    const input = inputRef.current;
    if (caret !== null && input && document.activeElement === input) {
      input.setSelectionRange(caret, caret);
    }
  }, [value]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const typed = event.currentTarget.value;
    const cursor = event.currentTarget.selectionStart ?? typed.length;
    const digits = mobileDigits(typed, rules);
    const digitsBeforeCursor = mobileDigits(typed.slice(0, cursor), rules).length;
    const formatted = formatMobile(digits, rules);
    let caret = formatMobile(digits.slice(0, digitsBeforeCursor), rules).length;

    if (digitsBeforeCursor < digits.length && formatted.startsWith(rules.separator, caret)) {
      caret += rules.separator.length;
    }

    caretRef.current = caret;
    onChange(digits);
  };

  return (
    <Field id={id} label={label ?? t('phone.label')} hint={hint} error={error}>
      <div className={styles.phone}>
        {showCountryCode && (
          <span className={cx(inputStyles.input, styles.cc)}>
            <span className="visually-hidden">{t('phone.countryCodeLabel')}</span>
            {rules.dialCode}
          </span>
        )}
        <span className={cx(styles.inputWrap, withIcon && inputStyles.withIcon)}>
          {withIcon && <Icon name="mobile" size="sm" />}
          <input
            id={id}
            ref={inputRef}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            required={required}
            placeholder={t(showCountryCode ? 'phone.placeholder' : 'phone.placeholderNoCode', {
              length: rules.length,
            })}
            maxLength={mobileInputLength(rules)}
            value={formatMobile(value, rules)}
            onChange={handleChange}
            onBlur={onBlur}
            className={cx(inputStyles.input, Boolean(error) && inputStyles.error)}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy(id, hint, error)}
          />
        </span>
      </div>
    </Field>
  );
}
