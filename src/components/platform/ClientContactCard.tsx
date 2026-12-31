import { useContent } from '@/api/hooks';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsParts';
import { Input, Textarea } from '@/components/ui';
import type { ClientDraft } from '@/lib/platform';
import styles from './Platform.module.css';

/** Who to call at the client, its tax number, and our own notes. */
export function ClientContactCard({
  draft,
  set,
}: {
  draft: ClientDraft;
  set: (patch: Partial<ClientDraft>) => void;
}) {
  const t = useContent('common');
  return (
    <SettingsCard title={t('platform.contact.title')}>
      <div className={styles.fields}>
        {(['name', 'phone', 'email', 'taxNumber'] as const).map((field) => (
          <Input
            key={field}
            id={`contact-${field}`}
            label={t(`platform.contact.${field}`)}
            type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
            maxLength={field === 'name' ? 80 : field === 'email' ? 120 : 30}
            value={draft.contact[field]}
            onChange={(event) =>
              set({ contact: { ...draft.contact, [field]: event.target.value } })
            }
          />
        ))}
      </div>
      <Textarea
        id="client-notes"
        label={t('platform.contact.notes')}
        hint={t('platform.contact.notesHint')}
        maxLength={2000}
        rows={4}
        value={draft.notes}
        onChange={(event) => set({ notes: event.target.value })}
      />
    </SettingsCard>
  );
}
