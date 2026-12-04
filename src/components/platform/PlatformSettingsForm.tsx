'use client';

import { useState } from 'react';
import type { PackagePlan, PlatformSettings } from '@/api/contracts';
import { failedMessage, useRefusedFields } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useUpdatePlatformSettings } from '@/api/mutations';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsEditor';
import { Banner, Button, Input, Select } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import styles from './Platform.module.css';

const CONTACTS = ['supportPhone', 'supportWhatsapp', 'supportEmail'] as const;
const BUSINESS = ['businessName', 'businessAddress', 'businessTaxId', 'receiptNote'] as const;
const MAX: Record<(typeof BUSINESS)[number], number> = {
  businessName: 120,
  businessAddress: 200,
  businessTaxId: 30,
  receiptNote: 200,
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The trial new clients get, and the support contact clients see. */
export function PlatformSettingsForm({
  platformKey,
  by,
  settings,
  packages,
}: {
  platformKey: string;
  by: string;
  settings: PlatformSettings;
  packages: PackagePlan[];
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const update = useUpdatePlatformSettings(platformKey);
  const [draft, setDraft] = useState(settings);
  // The last save's error (its words under the form), or null; the boxes it refused.
  const [failed, setFailed] = useState<unknown>(null);
  const refused = useRefusedFields();
  const [tried, setTried] = useState(false);
  const changed = (Object.keys(draft) as (keyof PlatformSettings)[]).filter(
    (k) => draft[k] !== settings[k],
  );
  const email = draft.supportEmail.trim();
  const wrong = {
    supportEmail: !!email && !EMAIL.test(email),
    businessName: !draft.businessName.trim(),
  };
  const errorOf = (key: keyof PlatformSettings) =>
    key in wrong && tried && wrong[key as keyof typeof wrong]
      ? t(`platform.settings.errors.${key as keyof typeof wrong}`)
      : refused.has(key)
        ? t('platform.settings.errors.check')
        : undefined;
  const edit = (key: keyof PlatformSettings, value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    refused.clear(key);
  };

  const save = () => {
    setFailed(null);
    setTried(true);
    if (Object.values(wrong).some(Boolean)) return;
    update.mutate(
      { by, ...Object.fromEntries(changed.map((k) => [k, draft[k]])) },
      {
        onSuccess: () => {
          setTried(false);
          showToast(t('platform.settings.saved'));
        },
        onError: (error) => {
          refused.take(error);
          setFailed(error);
        },
      },
    );
  };

  return (
    <SettingsCard
      title={t('platform.settings.title')}
      hint={t('platform.settings.hint')}
      action={
        <Button size="sm" disabled={!changed.length} loading={update.isPending} onClick={save}>
          {t('platform.settings.save')}
        </Button>
      }
    >
      <div className={styles.fields}>
        <Input
          id="trial-days"
          type="number"
          inputMode="numeric"
          min={0}
          max={365}
          label={t('platform.settings.trialDays')}
          value={String(draft.trialDays)}
          onChange={(event) => {
            const n = Number.parseInt(event.target.value, 10);
            setDraft((d) => ({
              ...d,
              trialDays: Number.isNaN(n) ? 0 : Math.min(Math.max(n, 0), 365),
            }));
          }}
        />
        <Select
          id="trial-plan"
          label={t('platform.settings.trialPlan')}
          value={draft.trialPlan}
          onChange={(event) => setDraft((d) => ({ ...d, trialPlan: event.target.value }))}
        >
          {packages.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </Select>
        {CONTACTS.map((key) => (
          <Input
            key={key}
            id={`platform-${key}`}
            type={key === 'supportEmail' ? 'email' : 'tel'}
            maxLength={key === 'supportEmail' ? 120 : 30}
            label={t(`platform.settings.${key}`)}
            value={draft[key]}
            error={errorOf(key)}
            onChange={(event) => edit(key, event.target.value)}
          />
        ))}
      </div>
      <h3 className={styles.groupTitle}>{t('platform.settings.business')}</h3>
      <p className={styles.muted}>{t('platform.settings.businessHint')}</p>
      <div className={styles.fields}>
        {BUSINESS.map((key) => (
          <Input
            key={key}
            id={`platform-${key}`}
            maxLength={MAX[key]}
            label={t(`platform.settings.${key}`)}
            value={draft[key]}
            error={errorOf(key)}
            onChange={(event) => edit(key, event.target.value)}
          />
        ))}
      </div>
      {failed !== null && (
        <Banner tone="err" icon="alert" live="assertive">
          {failedMessage(t, failed, t('platform.settings.failed'), refused.refused.length > 0)}
        </Banner>
      )}
    </SettingsCard>
  );
}
