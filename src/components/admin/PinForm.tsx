'use client';

import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { useSetPin } from '@/api/mutations';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { Banner, Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { isEasyPin, isPin } from '@/lib/staffPin';
import { PasswordInput } from './NewPasswordStep';
import frame from './AdminLogin.module.css';

/**
 * A new PIN, typed twice, saved with the password that lets them (typed in the PIN window; the
 * one just used on the sign-in page). Messages sit under their boxes.
 */
export function usePinForm({ password, onDone }: { password: string; onDone: () => void }) {
  const t = useContent('common');
  const { showToast } = useToast();
  const save = useSetPin();
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const problem = !isPin(pin)
    ? t('adminPin.short')
    : isEasyPin(pin)
      ? t('adminPin.easy')
      : undefined;
  const mismatch = again !== pin ? t('adminPin.mismatch') : undefined;
  const wrongPassword = isApiError(save.error, 'wrong_password');
  const digits = (text: string) => text.replace(/\D/g, '').slice(0, 4);

  return {
    tried,
    wrongPassword,
    forgetError: () => save.reset(),
    pending: save.isPending,
    failed:
      save.isError && !wrongPassword
        ? failedMessage(t, save.error, t('adminPin.failed'))
        : undefined,
    submit: (event: React.FormEvent) => {
      event.preventDefault();
      setTried(true);
      if (!password || problem || mismatch) return;
      save.mutate(
        { currentPassword: password, pin },
        {
          onSuccess: () => {
            showToast(t('adminPin.done'), { tone: 'success' });
            onDone();
          },
        },
      );
    },
    fields: (
      <>
        <PasswordInput
          id="own-pin"
          label={t('adminPin.pin')}
          toggleLabel={t('adminPin.show')}
          inputMode="numeric"
          value={pin}
          error={tried ? problem : undefined}
          onChange={(text) => setPin(digits(text))}
        />
        <PasswordInput
          id="own-pin-again"
          label={t('adminPin.again')}
          toggleLabel={t('adminPin.show')}
          inputMode="numeric"
          value={again}
          error={tried && !problem ? mismatch : undefined}
          onChange={(text) => setAgain(digits(text))}
        />
      </>
    ),
  };
}

/** Right after signing in, once per person on a device: a PIN, or not now. */
export function PinOffer({ password, onDone }: { password: string; onDone: () => void }) {
  const t = useContent('common');
  const form = usePinForm({ password, onDone });
  return (
    <>
      <header className={frame.intro}>
        <h1 className={frame.title}>{t('adminPin.offer.title')}</h1>
        <p className={frame.subtitle}>{t('adminPin.offer.body')}</p>
      </header>
      {(form.failed || form.wrongPassword) && (
        <Banner tone="err" icon="alert" live="assertive" className={frame.alert}>
          {form.failed ?? t('adminPin.failed')}
        </Banner>
      )}
      <form className={frame.form} method="post" onSubmit={form.submit} noValidate>
        {form.fields}
        <Button type="submit" block loading={form.pending} className={frame.submit}>
          {t('adminPin.save')}
        </Button>
        <Button variant="secondary" block disabled={form.pending} onClick={onDone}>
          {t('adminPin.offer.later')}
        </Button>
      </form>
    </>
  );
}
