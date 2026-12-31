import { useState } from 'react';
import { isApiError } from '@/api/client';
import type { ClientDetail } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useGoLive } from '@/api/mutations';
import { Banner, Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import styles from './Platform.module.css';

/** A demo becomes a real client; refused while a branch charges tax without its number (ADR-096). */
export function GoLiveDialog({
  platformKey,
  by,
  client,
  open,
  onClose,
}: {
  platformKey: string;
  by: string;
  client: ClientDetail;
  open: boolean;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const goLive = useGoLive(platformKey);
  // Said in the dialog, which stays open.
  const [untaxed, setUntaxed] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (goLive.isPending) return;
        onClose();
        setUntaxed(null);
      }}
      presentation="modal"
      title={t('platform.demo.title', { name: client.name })}
      footer={
        <div className={styles.dialogActions}>
          <Button
            variant="secondary"
            disabled={goLive.isPending}
            onClick={() => {
              onClose();
              setUntaxed(null);
            }}
          >
            {t('platform.suspend.cancel')}
          </Button>
          <Button
            loading={goLive.isPending}
            onClick={() =>
              // Awaited: going live reloads the client and starts this form again.
              void goLive
                .mutateAsync({ id: client.id, by })
                .then(() => showToast(t('platform.demo.done', { name: client.name })))
                .catch((error: unknown) => {
                  if (isApiError(error, 'tax_number_missing')) {
                    const branches = (error.body?.branches ?? []).join(', ');
                    setUntaxed(t('platform.demo.taxNumber', { branches }));
                    return;
                  }
                  showToast(failedMessage(t, error, t('platform.demo.failed')), {
                    tone: 'error',
                  });
                })
            }
          >
            {t('platform.demo.confirm')}
          </Button>
        </div>
      }
    >
      <div className={styles.dialogBody}>
        <p>{t('platform.demo.body')}</p>
        {untaxed && (
          <Banner tone="err" icon="alert" live="assertive">
            {untaxed}
          </Banner>
        )}
      </div>
    </Dialog>
  );
}
