'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useContent } from '@/api/hooks';
import { Icon, IconButton, Input } from '@/components/ui';
import type { InputProps } from '@/components/ui/Input/Input';
import { Field, describedBy } from '@/components/ui/Input/Field';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { DayCalendar } from '@/components/admin/reservations/DayCalendar';
import { cx } from '@/lib/cx';
import { NEPALI_RANGE } from '@/lib/nepaliCalendar';
import styles from './DateInput.module.css';

/** What a pick hands to `onChange`: shaped like an input's event, so call sites read it the same. */
type DateChange = { target: { value: string } };

export type DateInputProps = Omit<InputProps, 'type' | 'value' | 'min' | 'max' | 'onChange'> & {
  /** A calendar day, "2026-10-17", or '' for none. */
  value: string;
  min?: string;
  max?: string;
  onChange: (event: DateChange) => void;
};

/**
 * A date box for staff screens. The value is always the English calendar day ("2026-10-17");
 * a branch that shows the Nepali calendar picks from a Nepali month instead of the browser's
 * own date box. Elsewhere it is the plain date box.
 */
export function DateInput(props: DateInputProps) {
  const { calendar } = useAdminWorkspace().clock;
  return calendar === 'bs' ? <NepaliDateInput {...props} /> : <Input {...props} type="date" />;
}

function NepaliDateInput({
  id,
  label,
  optional,
  hint,
  error,
  hideLabel,
  className,
  value,
  min,
  max,
  required,
  disabled,
  onChange,
}: DateInputProps) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);

  // A press anywhere else closes the month (focus stays where the press put it).
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const first = min && min > NEPALI_RANGE.min ? min : NEPALI_RANGE.min;
  const last = max && max < NEPALI_RANGE.max ? max : NEPALI_RANGE.max;
  const calendarId = `${id}-calendar`;

  return (
    <Field
      id={id}
      label={label}
      optional={optional}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      className={className}
    >
      <div ref={box} className={styles.box}>
        <button
          ref={button}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="dialog"
          aria-required={required || undefined}
          className={cx(styles.button, Boolean(error) && styles.error)}
          disabled={disabled}
          aria-expanded={open}
          aria-controls={open ? calendarId : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          onClick={() => setOpen((o) => !o)}
        >
          <Icon name="calendar" size="sm" />
          <span className={cx(styles.value, !value && styles.empty)}>
            {value ? clock.day(value) : t('adminDateInput.choose')}
          </span>
        </button>
        {value && !required && !disabled && (
          <IconButton
            icon="x"
            size="sm"
            className={styles.clear}
            label={t('adminDateInput.clear')}
            onClick={() => onChange({ target: { value: '' } })}
          />
        )}
        {open && (
          <div className={styles.popover}>
            <DayCalendar
              id={calendarId}
              value={value}
              min={first}
              max={last}
              today={clock.dayKey(new Date())}
              onClose={close}
              onPick={(key) => {
                onChange({ target: { value: key } });
                close();
              }}
            />
          </div>
        )}
      </div>
    </Field>
  );
}
