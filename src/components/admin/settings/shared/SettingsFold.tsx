'use client';

import { useState, type ReactNode } from 'react';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { useAskedPart } from './AskedPart';
import styles from './SettingsFold.module.css';

/**
 * Settings changed less often, in one panel: a row each, closed until tapped (SettingsFold) or
 * always open (SettingsOpenRow).
 */
export function SettingsFolds({ children }: { children: ReactNode }) {
  return <div className={styles.folds}>{children}</div>;
}

/**
 * A part of a settings page that's folded away: its name and what it's set to now; a tap opens
 * it. It opens by itself when it holds a mistake or a change to look at (`hold`, and stays open
 * while it does) or when a link asks for it (?at=<id>). What was typed stays when it's closed.
 */
export function SettingsFold({
  id,
  title,
  value,
  hint,
  hold = false,
  children,
}: {
  id: string;
  title: string;
  /** What it's set to now ("Nepal · NPR"). */
  value: ReactNode;
  hint?: ReactNode;
  hold?: boolean;
  children: ReactNode;
}) {
  const asked = useAskedPart();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<{ hold: boolean; asked: typeof asked }>({
    hold: false,
    asked: null,
  });
  // While rendering, so it never shows closed first.
  if (seen.hold !== hold || seen.asked !== asked) {
    setSeen({ hold, asked });
    if (hold || (seen.asked !== asked && asked?.id === id)) setOpen(true);
  }

  return (
    <section className={styles.fold} data-open={open || undefined}>
      <h2 className={styles.title}>
        <button
          type="button"
          id={id}
          className={styles.head}
          aria-expanded={open}
          aria-controls={`${id}-part`}
          onClick={() => setOpen(hold || !open)}
        >
          <span className={styles.text}>
            <span className={styles.name}>{title}</span>
            <span className={styles.value}>{value}</span>
          </span>
          <Icon name="chevd" size="sm" className={styles.arrow} />
        </button>
      </h2>
      <div id={`${id}-part`} className={styles.part} hidden={!open}>
        {hint && <p className={styles.hint}>{hint}</p>}
        {children}
      </div>
    </section>
  );
}

/** A row of the panel with a button of its own ("Special dates", Add); what it holds is below. */
export function SettingsOpenRow({
  id,
  title,
  value,
  action,
  children,
}: {
  id: string;
  title: string;
  /** What it's set to now ("2 added"). */
  value: ReactNode;
  action: ReactNode;
  children?: ReactNode;
}) {
  const asked = useAskedPart()?.id === id;
  return (
    <section id={id} tabIndex={-1} className={cx(styles.fold, asked && styles.asked)}>
      <div className={styles.head}>
        <div className={styles.text}>
          <h2 className={styles.name}>{title}</h2>
          <p className={styles.value}>{value}</p>
        </div>
        {action}
      </div>
      {children && <div className={styles.part}>{children}</div>}
    </section>
  );
}
