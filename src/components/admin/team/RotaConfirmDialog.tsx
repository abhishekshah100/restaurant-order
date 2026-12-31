import { useContent } from '@/api/hooks';
import { Button, Dialog } from '@/components/ui';
import styles from './RotaPlanner.module.css';

/** Asks before the week is cleared or published. */
export function RotaConfirmDialog({
  kind,
  busy,
  onConfirm,
  onClose,
}: {
  kind: 'clear' | 'publish';
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t(`adminSettings.rota.${kind === 'clear' ? 'confirmClear' : 'confirmPublish'}.title`)}
      footer={
        <div className={styles.confirmActions}>
          <Button variant="secondary" onClick={onClose}>
            {t('adminSettings.rota.cancel')}
          </Button>
          <Button
            className={kind === 'clear' ? styles.danger : undefined}
            iconStart={kind === 'clear' ? 'trash' : 'check'}
            loading={busy}
            onClick={onConfirm}
          >
            {t(
              `adminSettings.rota.${kind === 'clear' ? 'confirmClear' : 'confirmPublish'}.confirm`,
            )}
          </Button>
        </div>
      }
    >
      <p className="t-small c2">
        {t(`adminSettings.rota.${kind === 'clear' ? 'confirmClear' : 'confirmPublish'}.body`)}
      </p>
    </Dialog>
  );
}
