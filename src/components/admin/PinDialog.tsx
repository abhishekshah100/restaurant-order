'use client';

import { useState } from 'react';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useRemovePin } from '@/api/mutations';
import { Banner, Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAdminPinSet } from '@/hooks/useAdminSession';
import { PasswordInput } from './NewPasswordStep';
import { usePinForm } from './PinForm';
import styles from './ChangePasswordDialog.module.css';

const FORM_ID = 'own-pin-form';

/** Set, change or remove my PIN, from the account menu (backend ADR-130): the password first. */
export function PinDialog({ onClose }: { onClose: () => void }) {
  const t = useContent('common');
  const { showToast } = useToast();
  const [set] = useState(useAdminPinSet() === true);
  const [password, setPassword] = useState('');
  const form = usePinForm({ password, onDone: onClose });
  const remove = useRemovePin();
  const removed = () => {
    showToast(t('adminPin.removed'), { tone: 'success' });
    onClose();
  };
  const failed =
    form.failed ?? (remove.isError ? failedMessage(t, remove.error, t('adminPin.failed')) : null);

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminPin.title')}
      footer={
        <div className={styles.actions}>
          {set ? (
            <Button
              variant="secondary"
              loading={remove.isPending}
              onClick={() => remove.mutate(undefined, { onSuccess: removed })}
            >
              {t('adminPin.remove')}
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              {t('adminPin.cancel')}
            </Button>
          )}
          <Button type="submit" form={FORM_ID} iconStart="check" loading={form.pending}>
            {t('adminPin.save')}
          </Button>
        </div>
      }
    >
      <form id={FORM_ID} className={styles.form} method="post" onSubmit={form.submit} noValidate>
        <p className={styles.hint}>{t(set ? 'adminPin.changeHint' : 'adminPin.hint')}</p>
        {failed && (
          <Banner tone="err" icon="alert" live="assertive">
            {failed}
          </Banner>
        )}
        <PasswordInput
          id="own-pin-password"
          label={t('adminPin.current')}
          toggleLabel={t('adminLogin.showPassword')}
          autoComplete="current-password"
          value={password}
          error={
            form.wrongPassword
              ? t('adminShell.password.wrong')
              : form.tried && !password
                ? t('adminShell.password.currentMissing')
                : undefined
          }
          onChange={(value) => {
            setPassword(value);
            if (form.wrongPassword) form.forgetError();
          }}
        />
        {form.fields}
      </form>
    </Dialog>
  );
}
