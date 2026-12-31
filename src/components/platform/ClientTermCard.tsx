import type { ClientDetail } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useResumePlatformClient } from '@/api/mutations';
import { SettingsCard } from '@/components/admin/settings/shared/SettingsParts';
import { Button, Chip, Input } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { addDays, termEnd, type ClientDraft } from '@/lib/platform';
import { RemindButton } from './RemindButton';
import { StatusTag } from './StatusTag';
import { shortDate, shortDateTime } from './clientDates';
import styles from './Platform.module.css';

/** The client's term: trial, paid dates and grace, a reminder, and suspending or resuming it. */
export function ClientTermCard({
  platformKey,
  by,
  client,
  draft,
  set,
  onSuspend,
}: {
  platformKey: string;
  by: string;
  client: ClientDetail;
  draft: ClientDraft;
  set: (patch: Partial<ClientDraft>) => void;
  /** Opens the Suspend window. */
  onSuspend: () => void;
}) {
  const t = useContent('common');
  const { showToast } = useToast();
  const resume = useResumePlatformClient(platformKey);
  const today = new Date();
  // A suspension planned (not started), or in place.
  const planned = client.suspension?.planned ? client.suspension : null;
  /** Resumed, or a planned suspension called off. */
  const unsuspend = async () => {
    try {
      await resume.mutateAsync({ id: client.id, by });
      showToast(
        t(planned ? 'platform.suspend.cancelled' : 'platform.suspend.resumed', {
          name: client.name,
        }),
      );
    } catch (error) {
      showToast(failedMessage(t, error, t('platform.suspend.failed')), { tone: 'error' });
    }
  };
  /** What the client's staff are told. */
  const noticeOf = (s: NonNullable<ClientDetail['suspension']>) =>
    s.notice === 'other' ? s.message : s.notice ? t(`platform.suspend.notices.${s.notice}`) : '';

  return (
    <SettingsCard
      title={t('platform.term.title')}
      hint={t('platform.term.hint')}
      action={
        client.suspension && !planned ? (
          <Button
            variant="primary"
            size="sm"
            loading={resume.isPending}
            onClick={() => void unsuspend()}
          >
            {t('platform.term.resume')}
          </Button>
        ) : (
          <span className={styles.row}>
            {planned && (
              <Button
                variant="ghost"
                size="sm"
                loading={resume.isPending}
                onClick={() => void unsuspend()}
              >
                {t('platform.suspend.cancelPlanned')}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={onSuspend}>
              {t('platform.term.suspend')}
            </Button>
          </span>
        )
      }
    >
      <div className={styles.status}>
        <StatusTag
          status={client.status}
          suspension={client.suspension}
          planChange={client.planChange}
        />
        <span>
          {planned
            ? t('platform.suspend.plannedLine', {
                date: shortDateTime(planned.startsAt),
                notice: noticeOf(planned),
              })
            : client.suspension?.finishing && client.suspension.finishUntil
              ? t('platform.suspend.finishingLine', {
                  time: shortDateTime(client.suspension.finishUntil),
                })
              : client.suspendedAt
                ? t('platform.term.suspendedOn', {
                    date: shortDate(client.suspendedAt),
                    reason: client.suspendReason ?? '',
                  })
                : client.lockAt
                  ? t('platform.term.statusLine', { date: shortDate(client.lockAt) })
                  : t('platform.term.noEnd')}
        </span>
      </div>
      <div className={styles.row}>
        <RemindButton platformKey={platformKey} by={by} client={client} />
        <span className={styles.muted}>
          {client.contactPhone
            ? client.remindedAt
              ? t('platform.overview.reminded', { date: shortDate(client.remindedAt) })
              : t('platform.remind.never')
            : t('platform.remind.noPhone')}
        </span>
      </div>
      <div className={styles.fields}>
        <div className={styles.tight}>
          <Input
            id="trial-ends"
            type="date"
            label={t('platform.term.trialEnds')}
            value={draft.trialEndsAt}
            onChange={(event) => set({ trialEndsAt: event.target.value })}
          />
          <div className={styles.row}>
            {[7, 15, 30].map((days) => (
              <Chip
                key={days}
                onClick={() => set({ trialEndsAt: addDays(draft.trialEndsAt, days, today) })}
              >
                {t('platform.term.add', { days })}
              </Chip>
            ))}
          </div>
        </div>
        <Input
          id="grace-days"
          type="number"
          inputMode="numeric"
          min={0}
          max={90}
          label={t('platform.term.grace')}
          hint={t('platform.term.graceHint')}
          value={String(draft.graceDays)}
          onChange={(event) => {
            const n = Number.parseInt(event.target.value, 10);
            set({ graceDays: Number.isNaN(n) ? 0 : Math.min(Math.max(n, 0), 90) });
          }}
        />
        <Input
          id="paid-from"
          type="date"
          label={t('platform.term.startsAt')}
          value={draft.startsAt}
          onChange={(event) => set({ startsAt: event.target.value })}
        />
        <div className={styles.tight}>
          <Input
            id="paid-until"
            type="date"
            label={t('platform.term.endsAt')}
            value={draft.endsAt}
            onChange={(event) => set({ endsAt: event.target.value })}
          />
          <div className={styles.row}>
            <Chip
              onClick={() =>
                set({
                  endsAt: termEnd(draft.startsAt || addDays('', 0, today), draft.billingCycle),
                  startsAt: draft.startsAt || addDays('', 0, today),
                })
              }
            >
              {t('platform.term.fillTerm')}
            </Chip>
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}
