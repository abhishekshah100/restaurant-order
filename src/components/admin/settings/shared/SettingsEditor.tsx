'use client';

import { useState, type ReactNode } from 'react';
import type { BranchSettingsResponse } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import type { Vars } from '@/api/translator';
import { useBranchSettings, useContent } from '@/api/hooks';
import { useUpdateBranchSettings } from '@/api/mutations';
import { Button, EmptyState, Icon } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { prefixSharedWith, sameSettings, type SettingsError } from '@/lib/branchSettings';
import { cx } from '@/lib/cx';
import type { BranchSettings, BranchSettingsSection } from '@/types/branchSettings';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { AskedPart, useAskedPart } from './AskedPart';
import { useLeaveGuard } from './useLeaveGuard';
import styles from './SettingsEditor.module.css';

/** What a settings page draws its form with. */
export interface SectionForm<K extends BranchSettingsSection> {
  /** The draft (the saved settings until something changes). */
  value: BranchSettings[K];
  /** As saved. */
  saved: BranchSettings[K];
  set: (next: BranchSettings[K]) => void;
  /** Every section as saved, and the choices. */
  data: BranchSettingsResponse;
  /** The draft's problems, first first. */
  errors: SettingsError[];
}

/**
 * One section of the branch's settings as a page (Settings › Branch details, Opening hours…):
 * its title, the form, and — once something changed — a bar to save or discard. Changes are
 * a draft until Save (PATCH …/settings with this section); leaving with changes asks first.
 * What's changed less often goes in SettingsFold; a link can open the page on one part (?at=).
 */
export function SettingsEditor<K extends BranchSettingsSection>({
  section,
  title,
  subtitle,
  check,
  messageVars,
  children,
}: {
  section: K;
  title: string;
  subtitle: string;
  /** The draft's problems (lib/branchSettings), shown in the save bar; Save waits for none. */
  check: (value: BranchSettings[K], data: BranchSettingsResponse) => SettingsError[];
  /** Values the problems' words take (e.g. the phone's `{dialCode}`). */
  messageVars?: (value: BranchSettings[K], data: BranchSettingsResponse) => Vars;
  children: (form: SectionForm<K>) => ReactNode;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const query = useBranchSettings(branch.id);

  if (query.data) {
    return (
      <Editor
        key={branch.id}
        {...{ section, title, subtitle, check, messageVars }}
        data={query.data}
      >
        {children}
      </Editor>
    );
  }
  if (query.isError) {
    return (
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('adminSettings.load.errorTitle')}
        actions={
          <Button iconStart="refresh" loading={query.isFetching} onClick={() => query.refetch()}>
            {t('adminSettings.load.retry')}
          </Button>
        }
      >
        {t('adminSettings.load.errorBody')}
      </EmptyState>
    );
  }
  return <SettingsSkeleton label={t('adminSettings.load.loading', { page: title })} />;
}

export function SettingsSkeleton({ label }: { label: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-label={label}>
      <span />
      <span />
    </div>
  );
}

function Editor<K extends BranchSettingsSection>({
  section,
  title,
  subtitle,
  check,
  messageVars,
  data,
  children,
}: {
  section: K;
  title: string;
  subtitle: string;
  check: (value: BranchSettings[K], data: BranchSettingsResponse) => SettingsError[];
  messageVars?: (value: BranchSettings[K], data: BranchSettingsResponse) => Vars;
  data: BranchSettingsResponse;
  children: (form: SectionForm<K>) => ReactNode;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const save = useUpdateBranchSettings();
  const saved = data.settings[section];
  const [draft, setDraft] = useState<BranchSettings[K] | null>(null);

  const value = draft ?? saved;
  const dirty = draft !== null && !sameSettings(draft, saved);
  const errors = check(value, data);
  useLeaveGuard(dirty, t('adminSettings.save.leave'));

  const submit = () => {
    if (!dirty || errors.length > 0) return;
    save.mutate(
      { branchId: branch.id, body: { [section]: value } },
      {
        onSuccess: () => {
          setDraft(null);
          showToast(t('adminSettings.save.saved', { page: title }), { tone: 'success' });
        },
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminSettings.save.failed')), { tone: 'error' }),
      },
    );
  };

  return (
    <div className={cx(styles.page, dirty && styles.withBar)}>
      <header className={styles.head}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.subtitle}>{subtitle}</p>
      </header>

      <AskedPart>{children({ value, saved, set: setDraft, data, errors })}</AskedPart>

      {dirty && (
        <SaveBar
          problem={
            errors.length > 0
              ? t(`adminSettings.errors.${errors[0]}`, messageVars?.(value, data))
              : undefined
          }
          saving={save.isPending}
          onDiscard={() => setDraft(null)}
          onSave={submit}
        />
      )}
    </div>
  );
}

/** Unsaved changes: what's wrong (or that they apply on saving), Discard and Save. */
function SaveBar({
  problem,
  saving,
  saveLabel,
  onDiscard,
  onSave,
}: {
  problem?: string;
  saving: boolean;
  saveLabel?: string;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const t = useContent('common');
  return (
    <div className={styles.saveBar} role="region" aria-label={t('adminSettings.save.unsaved')}>
      <div className={styles.saveText}>
        <strong>{t('adminSettings.save.unsaved')}</strong>
        <span role={problem ? 'alert' : undefined}>
          {problem ?? t('adminSettings.save.summary')}
        </span>
      </div>
      <div className={styles.saveActions}>
        <Button variant="secondary" onClick={onDiscard}>
          {t('adminSettings.save.discard')}
        </Button>
        <Button iconStart="check" loading={saving} disabled={Boolean(problem)} onClick={onSave}>
          {saveLabel ?? t('adminSettings.save.save')}
        </Button>
      </div>
    </div>
  );
}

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

/**
 * The words for a prefix another branch of the restaurant uses (ADR-097): `{prefix}` as this
 * branch's order codes or invoices would start, `{branch}` the other branch's short name ("a
 * removed branch" for one removed). For Branch details (`details`) or Tax (`tax`).
 */
export function usePrefixWords() {
  const t = useContent('common');
  return (
    section: 'details' | 'tax',
    orderPrefix: string | undefined,
    invoicePrefix: string | undefined,
    data: BranchSettingsResponse,
  ): Vars => {
    const shared = prefixSharedWith(
      section,
      orderPrefix,
      invoicePrefix,
      data.choices.takenPrefixes,
    );
    const prefix = (section === 'tax' && invoicePrefix?.trim()) || orderPrefix || '';
    return {
      prefix: prefix.trim().toUpperCase(),
      branch: shared?.removed ? t('adminSettings.details.removedBranch') : (shared?.branch ?? ''),
    };
  };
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
