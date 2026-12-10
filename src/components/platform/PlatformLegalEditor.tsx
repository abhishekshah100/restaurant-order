'use client';

import { useState } from 'react';
import type { LegalDoc, PlatformSettings } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent, usePlatformLegal } from '@/api/hooks';
import { useSavePlatformLegal } from '@/api/mutations';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsEditor';
import { LegalTextEditor } from '@/components/admin/settings/legal/LegalTextEditor';
import { Banner, Button, Skeleton, Tabs } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { legalSavedOn } from '@/lib/legalText';
import styles from './Platform.module.css';

const DOCS: readonly LegalDoc[] = ['privacy', 'terms'];

/**
 * Restova's own privacy notice and terms (Settings tab): what guests of every client read until
 * the client writes its own. Every save is kept; the newest counts (backend ADR-071).
 */
export function PlatformLegalEditor({
  platformKey,
  by,
  settings,
}: {
  platformKey: string;
  by: string;
  settings: PlatformSettings;
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const legal = usePlatformLegal(platformKey);
  const save = useSavePlatformLegal(platformKey);
  const [doc, setDoc] = useState<LegalDoc>('privacy');
  // Unsaved text per page (kept while switching pages); undefined: as saved.
  const [drafts, setDrafts] = useState<Partial<Record<LegalDoc, string>>>({});
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  const saved = legal.data?.[doc] ?? null;
  const value = drafts[doc] ?? saved?.body ?? '';
  const changed = drafts[doc] !== undefined && drafts[doc] !== (saved?.body ?? '');
  const empty = !value.trim();

  const onSave = () => {
    setFailed(null);
    setTried(true);
    if (empty) return;
    save.mutate(
      { doc, body: { body: value, by } },
      {
        onSuccess: () => {
          setTried(false);
          setDrafts(({ [doc]: _, ...rest }) => rest);
          showToast(t('adminLegal.savedToast'));
        },
        onError: setFailed,
      },
    );
  };

  return (
    <SettingsCard
      title={t('platform.legal.title')}
      hint={t('platform.legal.hint')}
      action={
        <Button size="sm" disabled={!changed} loading={save.isPending} onClick={onSave}>
          {t('adminLegal.save')}
        </Button>
      }
    >
      <Tabs
        label={t('adminLegal.pages')}
        value={doc}
        onChange={(id) => {
          setDoc(id as LegalDoc);
          setTried(false);
          setFailed(null);
        }}
        items={DOCS.map((d) => ({ id: d, label: t(`legal.${d}`) }))}
      />
      {legal.isPending ? (
        <Skeleton height={360} />
      ) : legal.isError ? (
        <Banner tone="err" icon="alert">
          {t('adminLegal.loadFailed')}
        </Banner>
      ) : (
        <>
          <p className={styles.muted}>
            {saved
              ? t('adminLegal.savedOn', { date: legalSavedOn(saved.savedAt), name: saved.savedBy })
              : t('adminLegal.never')}
          </p>
          <LegalTextEditor
            id={`platform-legal-${doc}`}
            label={t(`legal.${doc}`)}
            value={value}
            error={tried && empty ? t('adminLegal.empty') : undefined}
            onChange={(text) => setDrafts((d) => ({ ...d, [doc]: text }))}
            values={{
              restaurant: t('adminLegal.example.restaurant'),
              phone: t('adminLegal.example.phone'),
              company: settings.businessName.trim() || null,
              address: settings.businessAddress.trim() || null,
              email: settings.supportEmail.trim() || null,
            }}
          />
          {failed !== null && (
            <Banner tone="err" icon="alert" live="assertive">
              {failedMessage(t, failed, t('adminLegal.failed'), false)}
            </Banner>
          )}
        </>
      )}
    </SettingsCard>
  );
}
