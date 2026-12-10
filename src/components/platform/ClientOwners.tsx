'use client';

import { useState } from 'react';
import type { ClientOwner, OwnerPasswordReset } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent, usePlatformOwners } from '@/api/hooks';
import { useResetOwnerPassword } from '@/api/mutations';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsEditor';
import { Banner, Button, Dialog, Tag } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import styles from './Platform.module.css';

/**
 * A client's owners (its restaurant-wide logins), each with how they sign in and when they last
 * did. One who's locked out gets a new password (asked first), shown here once to read or send
 * to them; they choose their own at the next sign-in (restaurant-backend › ADR-068).
 */
export function ClientOwners({
  platformKey,
  by,
  clientId,
}: {
  platformKey: string;
  by: string;
  clientId: string;
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const owners = usePlatformOwners(platformKey, clientId).data;
  const reset = useResetOwnerPassword(platformKey);
  const [asking, setAsking] = useState<ClientOwner | null>(null);
  const [made, setMade] = useState<{ owner: ClientOwner; result: OwnerPasswordReset } | null>(null);
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

  const confirm = async (owner: ClientOwner) => {
    try {
      const result = await reset.mutateAsync({ id: clientId, staffId: owner.id, by });
      setAsking(null);
      setMade({ owner, result });
    } catch (error) {
      showToast(failedMessage(t, error, t('platform.owners.failed')), { tone: 'error' });
    }
  };

  if (!owners) return null;
  const login = (o: ClientOwner) => o.email || o.phone;

  return (
    <SettingsCard title={t('platform.owners.title')} hint={t('platform.owners.hint')}>
      {owners.length === 0 ? (
        <p className={styles.muted}>{t('platform.owners.none')}</p>
      ) : (
        <ul className={styles.payments}>
          {owners.map((o) => (
            <li key={o.id} className={styles.payment}>
              <div className={styles.tight}>
                <strong>{o.name}</strong>
                <span className={styles.muted}>
                  {t('platform.owners.who', { role: o.role, email: o.email, phone: o.phone })}
                </span>
                <span className={styles.muted}>
                  {o.lastSignInAt
                    ? t('platform.owners.lastSignIn', { date: date(o.lastSignInAt) })
                    : t('platform.owners.never')}
                </span>
              </div>
              <div className={styles.row}>
                {!o.active && <Tag variant="warn">{t('platform.owners.off')}</Tag>}
                <Button
                  size="sm"
                  variant="secondary"
                  iconStart="lock"
                  onClick={() => setAsking(o)}
                  aria-label={t('platform.owners.resetFor', { name: o.name })}
                >
                  {t('platform.owners.reset')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {asking && (
        <Dialog
          open
          onClose={() => setAsking(null)}
          presentation="modal"
          title={t('platform.owners.askTitle', { name: asking.name })}
          footer={
            <div className={styles.dialogActions}>
              <Button variant="secondary" onClick={() => setAsking(null)}>
                {t('platform.owners.keep')}
              </Button>
              <Button
                iconStart="lock"
                loading={reset.isPending}
                onClick={() => void confirm(asking)}
              >
                {t('platform.owners.confirm')}
              </Button>
            </div>
          }
        >
          <p className={styles.muted}>{t('platform.owners.askBody')}</p>
        </Dialog>
      )}

      {made && (
        <Dialog
          open
          onClose={() => setMade(null)}
          presentation="modal"
          title={t('platform.owners.madeTitle', { name: made.owner.name })}
          footer={
            <div className={styles.dialogActions}>
              <Button onClick={() => setMade(null)}>{t('platform.newClient.done')}</Button>
            </div>
          }
        >
          <div className={styles.dialogBody}>
            <Banner tone="warn" icon="alert">
              {t('platform.newClient.once')}
            </Banner>
            <dl className={styles.credentials}>
              <dt>{t('platform.newClient.signIn')}</dt>
              <dd>{login(made.owner)}</dd>
              <dt>{t('platform.newClient.password')}</dt>
              <dd>{made.result.password}</dd>
            </dl>
            <Button
              variant="secondary"
              size="sm"
              iconStart="copy"
              onClick={() =>
                void navigator.clipboard.writeText(
                  t('platform.owners.copyText', {
                    name: made.owner.name,
                    link: `${window.location.origin}/admin/login/`,
                    login: login(made.owner),
                    password: made.result.password,
                  }),
                )
              }
            >
              {t('platform.newClient.copy')}
            </Button>
          </div>
        </Dialog>
      )}
    </SettingsCard>
  );
}
