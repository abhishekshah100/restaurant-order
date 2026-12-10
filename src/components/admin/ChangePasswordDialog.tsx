'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useChangeOwnPassword } from '@/api/mutations';
import { Banner, Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { isPasswordLongEnough } from '@/lib/staffPassword';
import { PasswordInput } from './NewPasswordStep';
import styles from './ChangePasswordDialog.module.css';

const FORM_ID = 'change-password';

/**
 * Change my password (from the staff app's account menu, and the kitchen's): the current one, then
 * the new one twice (PATCH /admin/sessions/current/password). This device stays signed in; every
 * other one is signed out. Messages sit under their boxes; Save is always tappable.
 */
export function ChangePasswordDialog({
  className,
  onClose,
}: {
  /** The kitchen's theme, so the dialog matches it. */
  className?: string;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const change = useChangeOwnPassword();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);

  const wrong = isApiError(change.error, 'wrong_password');
  const currentProblem = !current
    ? t('adminShell.password.currentMissing')
    : wrong
      ? t('adminShell.password.wrong')
      : undefined;
  const problem = !isPasswordLongEnough(password)
    ? t('adminLogin.newPassword.short')
    : password === current
      ? t('adminShell.password.same')
      : undefined;
  const mismatch = again !== password ? t('adminLogin.newPassword.mismatch') : undefined;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!current || problem || mismatch) return;
    change.mutate(
      { currentPassword: current, newPassword: password },
      {
        onSuccess: () => {
          showToast(t('adminShell.password.done'), { tone: 'success' });
          onClose();
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminShell.password.title')}
      className={className}
      footer={
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onClose}>
            {t('adminShell.password.cancel')}
          </Button>
          <Button type="submit" form={FORM_ID} iconStart="check" loading={change.isPending}>
            {t('adminShell.password.save')}
          </Button>
        </div>
      }
    >
      <form id={FORM_ID} className={styles.form} method="post" onSubmit={submit} noValidate>
        <p className={styles.hint}>{t('adminShell.password.hint')}</p>
        {change.isError && !wrong && (
          <Banner tone="err" icon="alert" live="assertive">
            {failedMessage(t, change.error, t('adminShell.password.failed'))}
          </Banner>
        )}
        <PasswordInput
          id="own-current-password"
          label={t('adminShell.password.current')}
          toggleLabel={t('adminLogin.showPassword')}
          autoComplete="current-password"
          value={current}
          error={tried || wrong ? currentProblem : undefined}
          onChange={(value) => {
            setCurrent(value);
            if (wrong) change.reset();
          }}
        />
        <PasswordInput
          id="own-new-password"
          label={t('adminLogin.newPassword.password')}
          toggleLabel={t('adminLogin.showPassword')}
          value={password}
          error={tried ? problem : undefined}
          onChange={setPassword}
        />
        <PasswordInput
          id="own-new-password-again"
          label={t('adminLogin.newPassword.confirm')}
          toggleLabel={t('adminLogin.showPassword')}
          value={again}
          error={tried && !problem ? mismatch : undefined}
          onChange={setAgain}
        />
      </form>
    </Dialog>
  );
}
