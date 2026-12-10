'use client';

import { useContent } from '@/api/hooks';
import { useRenewQrCodes } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import styles from './NewQrDialog.module.css';

/**
 * "New QR code for Table 5?" (or for every table, without `table`): the printed code stops
 * working at once, so it's asked first (POST …/tables/:table/qr or …/tables/qr-codes; backend
 * only, `tables.manage`; ADR-067).
 */
export function NewQrDialog({ table, onClose }: { table?: number; onClose: () => void }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const renew = useRenewQrCodes();
  const one = table !== undefined;

  const confirm = async () => {
    try {
      await renew.mutateAsync({ branchId: branch.id, ...(one ? { table } : {}) });
      showToast(one ? t('adminQr.renew.doneOne', { table }) : t('adminQr.renew.doneAll'), {
        tone: 'success',
      });
      onClose();
    } catch {
      showToast(t('adminQr.renew.failed'), { tone: 'error' });
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={one ? t('adminQr.renew.titleOne', { table }) : t('adminQr.renew.titleAll')}
      footer={
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onClose}>
            {t('adminQr.renew.keep')}
          </Button>
          <Button iconStart="check" loading={renew.isPending} onClick={() => void confirm()}>
            {one ? t('adminQr.renew.confirmOne') : t('adminQr.renew.confirmAll')}
          </Button>
        </div>
      }
    >
      <p className={styles.body}>
        {one ? t('adminQr.renew.bodyOne', { table }) : t('adminQr.renew.bodyAll')}
      </p>
    </Dialog>
  );
}
