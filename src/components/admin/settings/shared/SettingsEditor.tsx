'use client';

import { useState, type ReactNode } from 'react';
import type { BranchSettingsResponse } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import type { Vars } from '@/api/translator';
import { useBranchSettings, useContent } from '@/api/hooks';
import { useUpdateBranchSettings } from '@/api/mutations';
import { Button, EmptyState } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { prefixSharedWith, sameSettings, type SettingsError } from '@/lib/branchSettings';
import { cx } from '@/lib/cx';
import type { BranchSettings, BranchSettingsSection } from '@/types/branchSettings';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { AskedPart } from './AskedPart';
import { SettingsSkeleton } from './SettingsParts';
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
              ? t(`adminSettings.errors.${errors[0]!}`, messageVars?.(value, data))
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
