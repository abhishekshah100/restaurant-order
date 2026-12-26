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
import { Banner, Button, Icon, Input } from '@/components/ui';
import { selectAdminBranch, signInAdmin, staffKey } from '@/lib/adminAuth';
import { useAdminToken } from '@/hooks/useAdminSession';
import { adminLanding } from '@/lib/adminBranches';
import { adminLoginSchema, type AdminLoginValues } from '@/lib/adminLogin';
import { IDLE_LIMIT_MS, localStore, placeOf, signedOutIdle } from '@/lib/idleSignOut';
import { NewPasswordStep } from './NewPasswordStep';
import styles from './AdminLogin.module.css';

/** The sign-out note only changes on another page. */
const noChange = () => () => undefined;
const ADMIN_BRAND = 'Restova';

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
    defaultValues: { identity: '', password: '' },
  });

  const [given, setGiven] = useState('');
  const onSubmit = (values: AdminLoginValues) => {
    setGiven(values.password);
    login.mutate(values, { onSuccess: signInAdmin });
  };

  useEffect(() => {
    if (!signedInNow || choosingPassword || !branches.data) return;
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
  }, [branches.data, signedInNow, choosingPassword, router, staff]);

  const fillDemoAccount = () => {
    if (!demoAccount) return;
    setValue('identity', demoAccount.identity);
    setValue('password', demoAccount.password);
    clearErrors();
    login.reset();
  };

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <div className={styles.brand}>
          <Icon name="olive" size="lg" className={styles.brandMark} />
          <span className={styles.brandText}>
            <span className={styles.brandName}>{ADMIN_BRAND}</span>
            <span className={styles.descriptor}>{t('adminLogin.descriptor')}</span>
          </span>
        </div>
        <div className={styles.story}>
          <p className={styles.headline}>{t('adminLogin.panel.headline')}</p>
          <span className={styles.rule} aria-hidden="true" />
          <p className={styles.supporting}>{t('adminLogin.panel.body')}</p>
        </div>
      </section>

      <div className={styles.formPane}>
        <div className={styles.card}>
          {choosingPassword ? (
            <NewPasswordStep
              given={given}
              onDone={() => {
                setPasswordChosen(true);
                void branches.refetch();
              }}
            />
          ) : (
            <>
              <header className={styles.intro}>
                <h1 className={styles.title}>{t('adminLogin.title')}</h1>
                <p className={styles.subtitle}>{t('adminLogin.subtitle')}</p>
              </header>

              {idle && !login.isError && (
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
              <form
                className={styles.form}
                method="post"
                onSubmit={handleSubmit(onSubmit)}
                noValidate
              >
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
        </div>
      </div>
    </main>
  );
}
