'use client';

import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { useAskedPart } from './AskedPart';
import styles from './SettingsEditor.module.css';

/*
 * What a settings page is made of, apart from the form that saves (SettingsEditor): the panel, the
 * switch, the note, the number field's text. Pages elsewhere use them too, without the form.
 */

/**
 * A panel of related settings, titled unless the page's own title says it all. `id`: a link can
 * open the page on it (?at=), and it's then outlined.
 */
export function SettingsCard({
  id,
  title,
  hint,
  action,
  children,
  className,
}: {
  id?: string;
  title?: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const asked = useAskedPart()?.id;
  return (
    <section
      id={id}
      tabIndex={id ? -1 : undefined}
      className={cx(styles.card, id !== undefined && id === asked && styles.asked, className)}
    >
      {title && (
        <div className={styles.cardHead}>
          <div className={styles.cardText}>
            <h2 className={styles.cardTitle}>{title}</h2>
            {hint && <p className={styles.cardHint}>{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Fields side by side from 768px. */
export function FieldGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

/**
 * An on / off setting: its name, what the current choice means, and a switch. `plain`: a row of
 * the panel it's in, without a box of its own.
 */
export function ToggleRow({
  id,
  label,
  hint,
  checked,
  disabled,
  plain,
  onChange,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  plain?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={cx(styles.toggle, plain && styles.plain)} htmlFor={id}>
      <span className={styles.toggleText}>
        <span className={styles.toggleLabel} id={`${id}-label`}>
          {label}
        </span>
        {hint && (
          <span className={styles.toggleHint} id={`${id}-hint`}>
            {hint}
          </span>
        )}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className={styles.switch}
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

/** A note under a section: what a setting does for guests. */
export function SettingsNote({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'warn';
}) {
  return (
    <p className={cx(styles.note, tone === 'warn' && styles.noteWarn)}>
      <Icon name={tone === 'warn' ? 'alert' : 'info'} size="xs" />
      <span>{children}</span>
    </p>
  );
}

/**
 * The text of a number field, kept while it's typed ("2." on the way to "2.5"), and the number
 * it stands for (NaN when it isn't one). Follows the value when it changes from outside
 * (Discard).
 */
export function useNumberText(
  value: number | undefined,
  format: (n: number) => string,
  parse: (text: string) => number | undefined,
) {
  const [text, setText] = useState(() => (value === undefined ? '' : format(value)));
  const [seen, setSeen] = useState(value);
  if (!Object.is(seen, value)) {
    // Only a change from outside re-formats; typing keeps the text as typed.
    setSeen(value);
    if (!Object.is(parse(text), value)) setText(value === undefined ? '' : format(value));
  }
  return [text, setText] as const;
}

/** Two blocks in the page's place while it loads. */
export function SettingsSkeleton({ label }: { label: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-label={label}>
      <span />
      <span />
    </div>
  );
}

/** "2.5" → 2.5; "" → undefined; anything else → NaN. At most two decimals. */
export function parseDecimal(text: string): number | undefined {
  const v = text.trim();
  if (!v) return undefined;
  return /^\d{1,7}(\.\d{0,2})?$/.test(v) ? Number(v) : Number.NaN;
}

/** "45" → 45; "" → undefined; anything else → NaN. */
export function parseWhole(text: string): number | undefined {
  const v = text.trim();
  if (!v) return undefined;
  return /^\d{1,6}$/.test(v) ? Number(v) : Number.NaN;
}

/** 2.5 → "2.5", 30 → "30". */
export const formatDecimal = (n: number) => (Number.isFinite(n) ? String(n) : '');
