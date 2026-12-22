'use client';

import { useState } from 'react';
import type { NewClientResult, PackagePlan } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { useCreatePlatformClient } from '@/api/mutations';
import { isApiError } from '@/api/client';
import { failedMessage, useRefusedFields } from '@/api/formErrors';
import { Banner, Button, Chip, Dialog, Input, OptionGroup, Select } from '@/components/ui';
import { REGION_PRESETS } from '@/config/regions';
import { cleanTaxId, taxIdOf } from '@/lib/branchSettings';
import styles from './Platform.module.css';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Box =
  | 'name'
  | 'city'
  | 'address'
  | 'owner'
  | 'phone'
  | 'email'
  | 'password'
  | 'tables'
  | 'vat'
  | 'taxId'
  | 'legalName'
  | 'service';

/** Each box's field in the request (POST /platform/clients), for the server's refusals. */
const PATH_OF: Record<Box, string> = {
  name: 'name',
  city: 'branch.city',
  address: 'branch.address',
  owner: 'owner.name',
  phone: 'owner.phone',
  email: 'owner.email',
  password: 'owner.password',
  tables: 'tables',
  vat: 'tax',
  taxId: 'tax.taxId',
  legalName: 'tax.legalName',
  service: 'serviceChargeBp',
};

/** The country's usual service charge, as a percentage to type ("10"; "" for none). */
const serviceOf = (country: 'NP' | 'IN') => {
  const bp = REGION_PRESETS[country].tax.serviceCharge?.rateBp;
  return bp ? String(bp / 100) : '';
};

/**
 * New client: the restaurant, its first branch (Nepal or India), the owner's sign-in, how many
 * tables, whether it's registered for VAT (GST in India: asked, never assumed, audit H4; yes
 * needs the number and registered name), its service charge, the package and whether it starts
 * on the trial. Made live (Dev setup can't touch it),
 * its menu empty (loaded on the Dev setup tab). Then the owner's sign-in, shown once to pass on.
 */
export function NewClientDialog({
  platformKey,
  by,
  packages,
  onClose,
  onOpen,
}: {
  platformKey: string;
  by: string;
  packages: PackagePlan[];
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const t = useContent('common');
  const create = useCreatePlatformClient(platformKey);
  const [form, setForm] = useState({
    name: '',
    city: '',
    address: '',
    country: 'NP' as 'NP' | 'IN',
    owner: '',
    phone: '',
    email: '',
    password: '',
    tables: '10',
    plan:
      packages.find((p) => p.code === 'basic' && !p.hidden)?.code ??
      packages.find((p) => !p.hidden)?.code ??
      '',
    trial: true,
    // Not picked: a required answer.
    vat: undefined as 'yes' | 'no' | undefined,
    taxId: '',
    legalName: '',
    service: serviceOf('NP'),
  });
  const [problem, setProblem] = useState<string | null>(null);
  // Create was tapped: each wrong box says so. What the server still refused is marked too.
  const [tried, setTried] = useState(false);
  const refused = useRefusedFields();
  const [made, setMade] = useState<NewClientResult | null>(null);
  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    for (const key of Object.keys(patch)) {
      if (key in PATH_OF) refused.clear(PATH_OF[key as Box]);
    }
  };
  const tables = Number.parseInt(form.tables, 10);
  const phoneDigits = form.phone.replace(/[\s-]/g, '');
  const registered = form.vat === 'yes';
  const taxId = cleanTaxId(form.taxId);
  // A percentage, 0 to 30 (empty or 0: none), in basis points.
  const servicePercent = form.service.trim() === '' ? 0 : Number(form.service);
  const serviceBp = Math.round(servicePercent * 100);
  const wrong: Record<Box, boolean> = {
    name: !form.name.trim(),
    city: !form.city.trim(),
    address: !form.address.trim(),
    owner: !form.owner.trim(),
    phone: !/^\d{6,15}$/.test(phoneDigits),
    email: !!form.email.trim() && !EMAIL.test(form.email.trim()),
    password: !!form.password && form.password.length < 8,
    tables: !(tables >= 1 && tables <= 100),
    vat: form.vat === undefined,
    taxId: registered && !taxIdOf(form.country).pattern.test(taxId),
    legalName: registered && !form.legalName.trim(),
    service: !(servicePercent >= 0 && servicePercent <= 30),
  };
  // "VAT" in Nepal, "GST" in India.
  const taxName = t(`adminSettings.tax.taxNames.${form.country === 'IN' ? 'gst' : 'vat'}`);
  const taxIdKey = taxIdOf(form.country).key;
  const errorOf = (box: Box) =>
    (tried && wrong[box]) || refused.has(PATH_OF[box])
      ? t(`platform.newClient.errors.${box}`, { tax: taxName })
      : undefined;

  const save = async () => {
    setProblem(null);
    setTried(true);
    if (Object.values(wrong).some(Boolean)) return;
    try {
      const result = await create.mutateAsync({
        by,
        name: form.name.trim(),
        branch: { city: form.city.trim(), address: form.address.trim(), country: form.country },
        owner: {
          name: form.owner.trim(),
          phone: phoneDigits,
          ...(form.email.trim() ? { email: form.email.trim() } : {}),
          ...(form.password ? { password: form.password } : {}),
        },
        tables,
        plan: form.plan,
        trial: form.trial,
        tax: registered
          ? { registered, taxId, legalName: form.legalName.trim() }
          : { registered: false },
        serviceChargeBp: serviceBp > 0 ? serviceBp : null,
      });
      setMade(result);
    } catch (error) {
      const fields = refused.take(error);
      setProblem(
        isApiError(error, 'conflict')
          ? t('platform.newClient.exists')
          : failedMessage(t, error, t('platform.newClient.failed'), fields.length > 0),
      );
    }
  };

  if (made) {
    const link = `${window.location.origin}/admin/login/?branch=${encodeURIComponent(made.branchId)}`;
    return (
      <Dialog
        open
        onClose={onClose}
        presentation="modal"
        title={t('platform.newClient.madeTitle', { name: made.client.name })}
        footer={
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={onClose}>
              {t('platform.newClient.done')}
            </Button>
            <Button onClick={() => onOpen(made.client.id)}>{t('platform.newClient.open')}</Button>
          </div>
        }
      >
        <div className={styles.dialogBody}>
          <Banner tone="warn" icon="alert">
            {t('platform.newClient.once')}
          </Banner>
          <dl className={styles.credentials}>
            <dt>{t('platform.newClient.link')}</dt>
            <dd>{link}</dd>
            <dt>{t('platform.newClient.signIn')}</dt>
            <dd>{made.owner.email || made.owner.phone}</dd>
            {made.owner.email && (
              <>
                <dt>{t('platform.newClient.mobile')}</dt>
                <dd>{made.owner.phone}</dd>
              </>
            )}
            <dt>{t('platform.newClient.password')}</dt>
            <dd>{made.owner.password}</dd>
          </dl>
          <Button
            variant="secondary"
            size="sm"
            iconStart="copy"
            onClick={() =>
              void navigator.clipboard.writeText(
                t('platform.newClient.copyText', {
                  name: made.owner.name,
                  link,
                  login: made.owner.email || made.owner.phone,
                  password: made.owner.password,
                }),
              )
            }
          >
            {t('platform.newClient.copy')}
          </Button>
          <p className={styles.muted}>{t('platform.newClient.next')}</p>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={() => !create.isPending && onClose()}
      presentation="modal"
      title={t('platform.newClient.title')}
      footer={
        <div className={styles.dialogActions}>
          <Button variant="secondary" disabled={create.isPending} onClick={onClose}>
            {t('platform.suspend.cancel')}
          </Button>
          <Button loading={create.isPending} onClick={() => void save()}>
            {t('platform.newClient.create')}
          </Button>
        </div>
      }
    >
      <div className={styles.dialogBody}>
        <Input
          id="new-name"
          label={t('platform.newClient.name')}
          maxLength={60}
          value={form.name}
          error={errorOf('name')}
          onChange={(e) => set({ name: e.target.value })}
        />
        <div className={styles.row} role="group" aria-label={t('platform.newClient.country')}>
          {(['NP', 'IN'] as const).map((c) => (
            <Chip
              key={c}
              pressed={form.country === c}
              // Its own usual service charge and way of writing the number.
              onClick={() => set({ country: c, service: serviceOf(c) })}
            >
              {t(`platform.newClient.countries.${c}`)}
            </Chip>
          ))}
        </div>
        <div className={styles.fields}>
          <Input
            id="new-city"
            label={t('platform.newClient.city')}
            maxLength={40}
            value={form.city}
            error={errorOf('city')}
            onChange={(e) => set({ city: e.target.value })}
          />
          <Input
            id="new-address"
            label={t('platform.newClient.address')}
            maxLength={160}
            value={form.address}
            error={errorOf('address')}
            onChange={(e) => set({ address: e.target.value })}
          />
          <Input
            id="new-owner"
            label={t('platform.newClient.owner')}
            maxLength={100}
            value={form.owner}
            error={errorOf('owner')}
            onChange={(e) => set({ owner: e.target.value })}
          />
          <Input
            id="new-phone"
            type="tel"
            inputMode="numeric"
            label={t('platform.newClient.phone')}
            hint={t('platform.newClient.phoneHint')}
            value={form.phone}
            error={errorOf('phone')}
            onChange={(e) => set({ phone: e.target.value })}
          />
          <Input
            id="new-email"
            type="email"
            label={t('platform.newClient.email')}
            hint={t('platform.newClient.optional')}
            value={form.email}
            error={errorOf('email')}
            onChange={(e) => set({ email: e.target.value })}
          />
          <Input
            id="new-password"
            type="text"
            autoComplete="off"
            label={t('platform.newClient.passwordLabel')}
            hint={t('platform.newClient.passwordHint')}
            value={form.password}
            error={errorOf('password')}
            onChange={(e) => set({ password: e.target.value })}
          />
          <Input
            id="new-tables"
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            label={t('platform.newClient.tables')}
            value={form.tables}
            error={errorOf('tables')}
            onChange={(e) => set({ tables: e.target.value })}
          />
          <Select
            id="new-plan"
            label={t('platform.package.title')}
            value={form.plan}
            onChange={(e) => set({ plan: e.target.value })}
          >
            {packages
              .filter((p) => !p.hidden)
              .map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
          </Select>
        </div>
        <OptionGroup
          type="radio"
          id="new-vat"
          title={t('platform.newClient.vat.question', { tax: taxName })}
          value={form.vat}
          choices={[
            { id: 'yes', label: t('platform.newClient.vat.yes', { tax: taxName }) },
            { id: 'no', label: t('platform.newClient.vat.no', { tax: taxName }) },
          ]}
          onChange={(id) => set({ vat: id === 'yes' ? 'yes' : 'no' })}
        />
        {errorOf('vat') && (
          <p className={styles.fieldError} role="alert">
            {errorOf('vat')}
          </p>
        )}
        <div className={styles.fields}>
          {registered && (
            <>
              <Input
                id="new-tax-id"
                label={t(`adminSettings.tax.taxIds.${taxIdKey}`)}
                autoComplete="off"
                spellCheck={false}
                maxLength={24}
                value={form.taxId}
                error={errorOf('taxId')}
                onChange={(e) => set({ taxId: e.target.value.toUpperCase() })}
              />
              <Input
                id="new-legal-name"
                label={t('adminSettings.tax.invoice.legalName')}
                maxLength={120}
                value={form.legalName}
                error={errorOf('legalName')}
                onChange={(e) => set({ legalName: e.target.value })}
              />
            </>
          )}
          <Input
            id="new-service"
            type="number"
            inputMode="decimal"
            min={0}
            max={30}
            step={0.5}
            label={t('platform.newClient.service')}
            hint={t('platform.newClient.serviceHint')}
            value={form.service}
            error={errorOf('service')}
            onChange={(e) => set({ service: e.target.value })}
          />
        </div>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={form.trial}
            onChange={(e) => set({ trial: e.target.checked })}
          />
          {t('platform.newClient.trial')}
        </label>
        <p className={styles.muted}>{t('platform.newClient.menuNote')}</p>
        {problem && (
          <Banner tone="err" icon="alert" live="assertive">
            {problem}
          </Banner>
        )}
      </div>
    </Dialog>
  );
}
