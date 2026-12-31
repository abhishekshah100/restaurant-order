'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { ClientDetail, FeatureInfo, PackagePlan } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import {
  useContent,
  usePlatformClient,
  usePlatformFeatures,
  usePlatformPackages,
} from '@/api/hooks';
import { useCancelPlanChange, useUpdatePlatformClient } from '@/api/mutations';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsParts';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Banner, Button, Chip, Skeleton, Tag } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import {
  changesOf,
  downgradeOf,
  draftOf,
  HISTORY_PRESETS,
  LIMITS,
  priceOf,
  usageOf,
  withPackage,
  type ClientDraft,
  type Downgrade,
} from '@/lib/platform';
import { ClientAddons } from './ClientAddons';
import { ClientBranches } from './ClientBranches';
import { ClientContactCard } from './ClientContactCard';
import { ClientHistory } from './ClientHistory';
import { ClientOwners } from './ClientOwners';
import { ClientPayments } from './ClientPayments';
import { ClientPriceCard } from './ClientPriceCard';
import { ClientTermCard } from './ClientTermCard';
import { DowngradeDialog } from './DowngradeDialog';
import { FeatureToggles } from './FeatureToggles';
import { GoLiveDialog } from './GoLiveDialog';
import { LimitField } from './LimitField';
import { PackagePicker } from './PackagePicker';
import { StatusTag } from './StatusTag';
import { shortDate } from './clientDates';
import { saveProblem } from './saveProblem';
import styles from './Platform.module.css';

// Popups: each downloaded the first time it opens.
const SuspendDialog = dynamic(() => import('./SuspendDialog').then((m) => m.SuspendDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/** One client, loaded; the form starts again from what's saved after each change. */
export function ClientEditor({
  platformKey,
  by,
  clientId,
  onBack,
  onLoadMenu,
}: {
  platformKey: string;
  by: string;
  clientId: string;
  onBack: () => void;
  /** To the Dev setup tab, to load a menu into one of its branches. */
  onLoadMenu?: () => void;
}) {
  const t = useContent('common');
  const client = usePlatformClient(platformKey, clientId);
  const packages = usePlatformPackages(platformKey);
  const catalog = usePlatformFeatures(platformKey);

  return (
    <div className={styles.stack}>
      <div>
        <Button variant="ghost" size="sm" iconStart="back" onClick={onBack}>
          {t('platform.client.back')}
        </Button>
      </div>
      {client.isError || packages.isError || catalog.isError ? (
        <Banner tone="err" icon="alert" live="assertive">
          {t('platform.client.failed')}
        </Banner>
      ) : !client.data || !packages.data || !catalog.data ? (
        <Skeleton height={480} />
      ) : (
        <ClientForm
          // A saved change (a new history entry) starts the form again from the server's copy.
          key={`${client.data.history[0]?.at ?? ''}:${String(client.data.history.length)}`}
          platformKey={platformKey}
          by={by}
          client={client.data}
          packages={packages.data}
          catalog={catalog.data}
          onLoadMenu={onLoadMenu}
        />
      )}
    </div>
  );
}

function ClientForm({
  platformKey,
  by,
  client,
  packages,
  catalog,
  onLoadMenu,
}: {
  platformKey: string;
  by: string;
  client: ClientDetail;
  packages: PackagePlan[];
  catalog: FeatureInfo[];
  onLoadMenu?: (() => void) | undefined;
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const update = useUpdatePlatformClient(platformKey);
  const cancelChange = useCancelPlanChange(platformKey);
  const [goingLive, setGoingLive] = useState(false);
  const [draft, setDraft] = useState<ClientDraft>(() => draftOf(client));
  const [downgrade, setDowngrade] = useState<Downgrade | null>(null);
  // A lower package: now, or from the paid term's end (while one runs).
  const [downgradeAt, setDowngradeAt] = useState<'now' | 'termEnd'>('termEnd');
  const [suspending, setSuspending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const pkg = packages.find((p) => p.code === draft.plan);
  const body = changesOf(client, draft, by);
  const price = priceOf(draft.price);
  const set = (patch: Partial<ClientDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const today = new Date();

  // Awaited, not per-call callbacks: a saved change reloads the client and starts this form
  // again (its key), which would drop them.
  const save = async () => {
    if (!body) return;
    setProblem(null);
    // Planned for the term's end: the package alone (its limits and features come with it on
    // the day); anything else changed applies now.
    const planned = downgrade !== null && canWait && downgradeAt === 'termEnd';
    const { limits: _, features: __, ...rest } = body;
    try {
      const saved = await update.mutateAsync({
        id: client.id,
        body: planned ? { ...rest, planFrom: 'termEnd' } : body,
      });
      showToast(
        planned && saved.planChange
          ? t('platform.downgrade.planned', {
              name: client.name,
              plan: saved.planChange.name,
              date: shortDate(saved.planChange.at),
            })
          : t('platform.save.saved', { name: client.name }),
      );
    } catch (error) {
      setProblem(saveProblem(t, error));
    } finally {
      setDowngrade(null);
    }
  };

  // A package change to plan for the paid term's end: one is running.
  const canWait =
    draft.plan !== client.plan.code &&
    client.paidUntil !== null &&
    Date.parse(client.paidUntil) > today.getTime();
  const lockedParts = (['branches', 'staff', 'tables', 'dishes'] as const)
    .filter((k) => client.locked[k] > 0)
    .map((k) => t.plural(`platform.downgrade.locked.${k}`, client.locked[k]));
  const cancelPlanChange = async () => {
    try {
      await cancelChange.mutateAsync({ id: client.id, by });
      showToast(t('platform.downgrade.cancelled', { name: client.name }));
    } catch (error) {
      showToast(failedMessage(t, error, t('platform.save.failed')), { tone: 'error' });
    }
  };

  const trySave = () => {
    if (Number.isNaN(price)) return setProblem(t('platform.price.invalid'));
    if (draft.startsAt && draft.endsAt && draft.endsAt <= draft.startsAt) {
      return setProblem(t('platform.save.endsBeforeStart'));
    }
    const lower = downgradeOf(client, draft);
    if (lower) setDowngrade(lower);
    else void save();
  };

  const changed = body ? Object.keys(body).filter((k) => k !== 'by') : [];

  return (
    <>
      <header className={styles.spread}>
        <div className={styles.tight}>
          <h2 className={styles.title}>{client.name}</h2>
          <span className={styles.muted}>
            {t.plural('platform.branches.count', client.branches.length)} ·{' '}
            {t('platform.client.since', { date: shortDate(client.createdAt) })}
          </span>
        </div>
        <div className={styles.row}>
          {client.demo && <Tag variant="warn">{t('platform.demo.tag')}</Tag>}
          <StatusTag
            status={client.status}
            suspension={client.suspension}
            planChange={client.planChange}
          />
          {client.demo && (
            <Button size="sm" iconStart="check" onClick={() => setGoingLive(true)}>
              {t('platform.demo.goLive')}
            </Button>
          )}
        </div>
      </header>

      {client.demo && (
        <Banner tone="warn" icon="alert">
          {t('platform.demo.warning')}
        </Banner>
      )}

      <ClientBranches client={client} onLoadMenu={onLoadMenu} />

      <ClientOwners platformKey={platformKey} by={by} clientId={client.id} />

      <SettingsCard title={t('platform.package.title')} hint={t('platform.package.hint')}>
        <div className={styles.row} role="group" aria-label={t('platform.term.cycle')}>
          {(['yearly', 'halfYearly'] as const).map((cycle) => (
            <Chip
              key={cycle}
              pressed={draft.billingCycle === cycle}
              onClick={() => set({ billingCycle: cycle })}
            >
              {t(`platform.term.cycles.${cycle}`)}
            </Chip>
          ))}
        </div>
        {client.planChange && (
          <div className={styles.status}>
            <span>
              {t('platform.downgrade.changeLine', {
                plan: client.planChange.name,
                date: shortDate(client.planChange.at),
                current: client.plan.name,
              })}
            </span>
            <Button
              variant="ghost"
              size="sm"
              loading={cancelChange.isPending}
              onClick={() => void cancelPlanChange()}
            >
              {t('platform.downgrade.cancelPlanned')}
            </Button>
          </div>
        )}
        <PackagePicker
          packages={packages.filter((p) => !p.hidden || p.code === client.plan.code)}
          value={draft.plan}
          current={client.plan.code}
          cycle={draft.billingCycle}
          onPick={(p) => setDraft((d) => withPackage(d, p, client.addons))}
        />
      </SettingsCard>

      <SettingsCard title={t('platform.limits.title')} hint={t('platform.limits.hint')}>
        {lockedParts.length > 0 && (
          <p className={styles.over}>
            {t('platform.downgrade.lockedLine', { list: lockedParts.join(' · ') })}
          </p>
        )}
        <div className={styles.limits}>
          {LIMITS.map(({ id, step, min, max }) => (
            <LimitField
              key={id}
              id={`limit-${id}`}
              name={t(`platform.limits.names.${id}`)}
              value={draft.limits[id]}
              step={step}
              {...(id === 'reportDays'
                ? { presets: HISTORY_PRESETS, about: t('platform.limits.historyHint') }
                : {})}
              {...(id === 'stations' ? { about: t('platform.limits.stationsHint') } : {})}
              {...(min !== undefined ? { min } : {})}
              {...(max !== undefined ? { max } : {})}
              packageValue={pkg?.limits[id] ?? null}
              used={usageOf(client.usage, id)}
              onChange={(value) => set({ limits: { ...draft.limits, [id]: value } })}
            />
          ))}
        </div>
      </SettingsCard>

      <SettingsCard title={t('platform.features.title')} hint={t('platform.features.hint')}>
        <FeatureToggles
          idPrefix="client-feature"
          value={draft.features}
          inPackage={pkg?.features ?? []}
          catalog={catalog}
          onChange={(features) => set({ features })}
        />
      </SettingsCard>

      <ClientTermCard
        platformKey={platformKey}
        by={by}
        client={client}
        draft={draft}
        set={set}
        onSuspend={() => setSuspending(true)}
      />

      <ClientPriceCard client={client} pkg={pkg} draft={draft} set={set} />

      <ClientContactCard draft={draft} set={set} />

      <ClientAddons platformKey={platformKey} by={by} client={client} />

      <ClientPayments platformKey={platformKey} by={by} client={client} />

      <SettingsCard title={t('platform.history.title')}>
        <ClientHistory history={client.history} packages={packages} catalog={catalog} />
      </SettingsCard>

      {problem && (
        <Banner tone="err" icon="alert" live="assertive">
          {problem}
        </Banner>
      )}

      {body && (
        <div className={styles.saveBar} role="region" aria-label={t('platform.save.pending')}>
          <span className={styles.saveSummary}>
            {t('platform.save.pending')} · {t('platform.save.summary', { count: changed.length })}
          </span>
          <div className={styles.row}>
            <Button
              variant="ghost"
              size="sm"
              disabled={update.isPending}
              onClick={() => {
                setDraft(draftOf(client));
                setProblem(null);
              }}
            >
              {t('platform.save.discard')}
            </Button>
            <Button size="sm" loading={update.isPending} onClick={trySave}>
              {t('platform.save.save')}
            </Button>
          </div>
        </div>
      )}

      <DowngradeDialog
        client={client}
        catalog={catalog}
        downgrade={downgrade}
        canWait={canWait}
        at={downgradeAt}
        onAt={setDowngradeAt}
        saving={update.isPending}
        onSave={() => void save()}
        onClose={() => setDowngrade(null)}
      />

      {suspending && (
        <SuspendDialog
          platformKey={platformKey}
          by={by}
          client={client}
          onClose={() => setSuspending(false)}
        />
      )}
      <GoLiveDialog
        platformKey={platformKey}
        by={by}
        client={client}
        open={goingLive}
        onClose={() => setGoingLive(false)}
      />
    </>
  );
}
