'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useAdminBranches, useContent, useDemoAdminAccount } from '@/api/hooks';
import { useBrandName, useBrandTitle } from '@/hooks/useBrandName';
import { useAdminLogin } from '@/api/mutations';
import { staffApi } from '@/api/endpoints/staff';
import { Banner, Button, Icon, Input } from '@/components/ui';
import { lockedStaff, selectAdminBranch, signInAdmin, staffKey } from '@/lib/adminAuth';
import { useAdminToken, useLockedStaff } from '@/hooks/useAdminSession';
import { ADMIN_PATHS, adminLanding } from '@/lib/adminBranches';
import { landingFor } from '@/lib/adminNav';
import { adminLoginSchema, type AdminLoginValues } from '@/lib/adminLogin';
import { IDLE_LIMIT_MS, localStore, placeOf, signedOutIdle } from '@/lib/idleSignOut';
import { notePinOffered, pinOffered } from '@/lib/staffPin';
import { forgetPasswordAsk, passwordAsked, type PasswordAsk } from '@/lib/staffSwitch';
import { canAt } from './shell/AdminWorkspace';
import { LockScreen } from './LockScreen';
import { LoginFrame } from './LoginFrame';
import { NewPasswordStep } from './NewPasswordStep';
import { PinOffer } from './PinForm';
import styles from './AdminLogin.module.css';

/** The sign-out note only changes on another page. */
const noChange = () => () => undefined;

export function AdminLogin() {
  const t = useContent('common');
  const brand = useBrandName();
  useBrandTitle(brand);
  const router = useRouter();
  const login = useAdminLogin();
  // The branches of the session just started decide where to go (one: its dashboard).
  const branches = useAdminBranches();
  const token = useAdminToken();
  // Signed out for nobody using the screen: said here until the next sign-in.
  const idle = useSyncExternalStore(
    noChange,
    () => signedOutIdle(localStore()),
    () => false,
  );
  const signedInNow = login.isSuccess && token === login.data.token;
  const staff = login.data && staffKey(login.data.admin);
  // Signed in with a password an admin gave them: their own first (the server waits for it).
  const [passwordChosen, setPasswordChosen] = useState(false);
  const choosingPassword = signedInNow && login.data.mustChangePassword === true && !passwordChosen;
  // Then, once per person on this device, a PIN: not for those who only use the kitchen screen,
  // which never locks.
  const [pinAnswered, setPinAnswered] = useState(false);
  const offeringPin =
    signedInNow &&
    !choosingPassword &&
    !pinAnswered &&
    login.data.pinSet === false &&
    (branches.data?.some((branch) => landingFor(canAt(branch)) !== ADMIN_PATHS.kitchen) ?? false);
  // People locked on this device: their names first, the form when someone asks for it.
  const locked = useLockedStaff();
  const [asked, setAsked] = useState<PasswordAsk | null>(passwordAsked);
  useEffect(forgetPasswordAsk, []);
  const branchesFailed = signedInNow && !choosingPassword && branches.isError;
  const demoAccount = useDemoAdminAccount();
  const [showPassword, setShowPassword] = useState(false);
  const schema = useMemo(() => adminLoginSchema(t.get('adminLogin.validation')), [t]);
  const {
    register,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<AdminLoginValues>({
    resolver: zodResolver(schema),
    defaultValues: { identity: asked?.identity ?? '', password: '' },
  });

  const [given, setGiven] = useState('');
  const onSubmit = (values: AdminLoginValues) => {
    setGiven(values.password);
    login.mutate(values, {
      onSuccess: (session) => {
        const key = staffKey(session.admin);
        setPinAnswered(pinOffered(localStore(), key));
        // Their locked sign-in here ends: this one takes its place.
        const old = lockedStaff().find((p) => staffKey(p.session.admin) === key);
        if (old) void staffApi.endAdminSession(old.session.token).catch(() => undefined);
        signInAdmin(session);
      },
    });
  };

  useEffect(() => {
    if (!signedInNow || choosingPassword || offeringPin || !branches.data) return;
    // The same person back after an idle sign-out carries on where they were.
    const place = placeOf(localStore(), staff, Date.now());
    const landing = adminLanding(branches.data, place);
    if (landing.select) {
      // Straight into the dashboard: a full page load, as from the branch picker (in-app, its
      // sidebar links mounting while the change is pending could freeze the tab).
      selectAdminBranch(landing.select);
      window.location.replace(landing.to);
      return;
    }
    router.replace(landing.to);
  }, [branches.data, signedInNow, choosingPassword, offeringPin, router, staff]);

  const fillDemoAccount = () => {
    if (!demoAccount) return;
    setValue('identity', demoAccount.identity);
    setValue('password', demoAccount.password);
    clearErrors();
    login.reset();
  };

  if (locked.length > 0 && !token && !asked && !login.isPending) {
    return (
      <LockScreen
        onPassword={(ask) => {
          setAsked(ask);
          setValue('identity', ask.identity ?? '');
        }}
      />
    );
  }

  return (
    <LoginFrame>
      {choosingPassword ? (
        <NewPasswordStep
          given={given}
          onDone={(password) => {
            setGiven(password);
            setPasswordChosen(true);
            void branches.refetch();
          }}
        />
      ) : offeringPin ? (
        <PinOffer
          password={given}
          onDone={() => {
            if (staff) notePinOffered(localStore(), staff);
            setPinAnswered(true);
          }}
        />
      ) : (
        <>
          <header className={styles.intro}>
            <h1 className={styles.title}>{t('adminLogin.title')}</h1>
            <p className={styles.subtitle}>{t('adminLogin.subtitle')}</p>
          </header>

          {asked?.reason && !login.isError && (
            <Banner tone="info" icon="lock" live="polite" className={styles.alert}>
              {t(asked.reason === 'tooMany' ? 'adminLock.tooMany' : 'adminLock.ended')}
            </Banner>
          )}

          {idle && !asked && !login.isError && (
            <Banner tone="info" icon="lock" live="polite" className={styles.alert}>
              {t('adminLogin.idleSignedOut', { minutes: IDLE_LIMIT_MS / 60_000 })}
            </Banner>
          )}

          {(login.isError || branchesFailed) && (
            <Banner tone="err" icon="alert" live="assertive" className={styles.alert}>
              {isApiError(login.error, 'invalid_credentials')
                ? t('adminLogin.errors.invalidCredentials')
                : isApiError(login.error, 'rate_limited')
                  ? t('adminLogin.errors.tooManyAttempts')
                  : // Switched off for being over the package's staff logins (ADR-056).
                    isApiError(login.error, 'plan_locked')
                    ? t('adminLogin.errors.planLocked')
                    : failedMessage(t, login.error, t('adminLogin.errors.requestFailed'))}
            </Banner>
          )}

          {/* POST: a submit before the page's script runs must never put the password in the URL. */}
          <form className={styles.form} method="post" onSubmit={handleSubmit(onSubmit)} noValidate>
            <Input
              id="admin-identity"
              label={t('adminLogin.identity')}
              icon="user"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={t('adminLogin.identityPlaceholder')}
              error={errors.identity?.message}
              {...register('identity')}
            />

            <div className={styles.passwordField}>
              <Input
                id="admin-password"
                label={t('adminLogin.password')}
                icon="lock"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder={t('adminLogin.passwordPlaceholder')}
                error={errors.password?.message}
                {...register('password')}
              />
              <button
                className={styles.passwordToggle}
                type="button"
                aria-label={t('adminLogin.showPassword')}
                aria-pressed={showPassword}
                aria-controls="admin-password"
                onClick={() => setShowPassword((visible) => !visible)}
              >
                <Icon name={showPassword ? 'eyeoff' : 'eye'} size="sm" />
              </button>
            </div>

            <Button
              type="submit"
              block
              loading={login.isPending || (login.isSuccess && !branchesFailed)}
              iconEnd="arrow"
              className={styles.submit}
            >
              {t('adminLogin.submit')}
            </Button>
          </form>

          {locked.length > 0 && !token && (
            <Button
              variant="secondary"
              block
              className={styles.back}
              onClick={() => setAsked(null)}
            >
              {t('adminLock.back')}
            </Button>
          )}

          {demoAccount && (
            <aside className={styles.demo} aria-labelledby="admin-demo-title">
              <div className={styles.demoText}>
                <p id="admin-demo-title" className={styles.demoTitle}>
                  {t('adminLogin.demo.title')}
                </p>
                <p className={styles.demoBody}>{t('adminLogin.demo.body')}</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className={styles.demoButton}
                onClick={fillDemoAccount}
              >
                {t('adminLogin.demo.use')}
              </Button>
            </aside>
          )}
        </>
      )}
    </LoginFrame>
  );
}
