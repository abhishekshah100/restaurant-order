'use client';

import { useState } from 'react';
import type { LegalDoc } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent, useRestaurantLegal } from '@/api/hooks';
import { useSaveRestaurantLegal } from '@/api/mutations';
import { LegalBody } from '@/components/legal/LegalBody';
import { LegalTextEditor } from './LegalTextEditor';
import preview from './LegalTextEditor.module.css';
import { Banner, Button, Tabs } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { legalSavedOn, type LegalValues } from '@/lib/legalText';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsCard, SettingsNote, SettingsSkeleton, ToggleRow } from '../shared/SettingsEditor';
import editor from '../shared/SettingsEditor.module.css';

const DOCS: readonly LegalDoc[] = ['privacy', 'terms'];

/** What the page is being changed to: Restova's text (null) or the restaurant's own. */
type Draft = { own: string | null };

/**
 * Settings › Restaurant info › Privacy & terms (the owner: `branches.manage`): the privacy notice
 * and terms of use guests read, for every branch. Restova's text unless the restaurant writes
 * its own (started from Restova's); switching back saves an empty text (backend ADR-071).
 */
export function LegalSettings() {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const query = useRestaurantLegal(branch.id);
  const save = useSaveRestaurantLegal();
  const [doc, setDoc] = useState<LegalDoc>('privacy');
  // Unsaved changes per page (kept while switching pages); undefined: as saved.
  const [drafts, setDrafts] = useState<Partial<Record<LegalDoc, Draft>>>({});
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);

  if (query.isError) {
    return (
      <Banner tone="err" icon="alert">
        {t('adminLegal.loadFailed')}
      </Banner>
    );
  }
  if (!query.data) return <SettingsSkeleton label={t('adminSettings.legal.loading')} />;

  const { own: savedOwn, platform } = query.data[doc];
  const own = drafts[doc] ? drafts[doc].own : (savedOwn?.body ?? null);
  const changed = drafts[doc] !== undefined && own !== (savedOwn?.body ?? null);
  const empty = own !== null && !own.trim();
  const values: LegalValues = {
    restaurant: branch.name,
    phone: t('adminLegal.example.phone'),
    company: null,
    address: null,
    email: null,
  };
  const change = (next: string | null) => {
    setDrafts((d) => ({ ...d, [doc]: { own: next } }));
    setFailed(null);
  };

  const onSave = () => {
    setFailed(null);
    setTried(true);
    if (empty) return;
    save.mutate(
      { branchId: branch.id, doc, body: own ?? '' },
      {
        onSuccess: () => {
          setTried(false);
          setDrafts(({ [doc]: _, ...rest }) => rest);
          showToast(t('adminLegal.savedToast'), { tone: 'success' });
        },
        onError: setFailed,
      },
    );
  };

  const shown = own === null ? platform : savedOwn;
  return (
    <div className={editor.page}>
      <header className={editor.head}>
        <h1 className={editor.title}>{t('adminSettings.sections.legal.title')}</h1>
        <p className={editor.subtitle}>{t('adminSettings.legal.subtitle')}</p>
      </header>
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
      <SettingsCard
        title={t(`legal.${doc}`)}
        hint={
          shown && !changed
            ? t('adminLegal.savedOn', { date: legalSavedOn(shown.savedAt), name: shown.savedBy })
            : undefined
        }
        action={
          <Button size="sm" disabled={!changed} loading={save.isPending} onClick={onSave}>
            {t('adminLegal.save')}
          </Button>
        }
      >
        <ToggleRow
          id={`legal-own-${doc}`}
          label={t('adminSettings.legal.ownLabel')}
          hint={t(
            own === null ? 'adminSettings.legal.usingRestova' : 'adminSettings.legal.usingOwn',
          )}
          checked={own !== null}
          disabled={save.isPending}
          // Their own text starts from Restova's (or what they saved before).
          onChange={(next) => change(next ? (savedOwn?.body ?? platform?.body ?? '') : null)}
        />
        {own === null ? (
          platform ? (
            <section className={preview.page} aria-label={t('adminLegal.preview')}>
              <LegalBody
                body={platform.body}
                values={values}
                restaurantFallback={t('adminLegal.restaurantFallback')}
              />
            </section>
          ) : (
            <SettingsNote>{t('adminSettings.legal.noDefault')}</SettingsNote>
          )
        ) : (
          <>
            <LegalTextEditor
              id={`legal-text-${doc}`}
              label={t('adminSettings.legal.textLabel')}
              value={own}
              error={tried && empty ? t('adminLegal.empty') : undefined}
              disabled={save.isPending}
              onChange={change}
              values={values}
            />
            <SettingsNote tone="warn">{t('adminSettings.legal.note')}</SettingsNote>
          </>
        )}
        {failed !== null && (
          <Banner tone="err" icon="alert" live="assertive">
            {failedMessage(t, failed, t('adminLegal.failed'))}
          </Banner>
        )}
      </SettingsCard>
    </div>
  );
}
