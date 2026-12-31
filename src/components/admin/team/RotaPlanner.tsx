'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useRotaWeek } from '@/api/hooks';
import { useRotaWeekAction, useSaveRotaShift } from '@/api/mutations';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Dialog, IconButton } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useNow } from '@/hooks/useNow';
import { atNoon } from '@/lib/dayRange';
import { addDays, copyOutcome, mondayOf } from '@/lib/rota';
import type { RotaWeekResponse } from '@/types/admin';
import { OptionsList } from '../OptionsList';
import { SettingsNote, SettingsSkeleton } from '../settings/shared/SettingsParts';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { RotaConfirmDialog } from './RotaConfirmDialog';
import { RotaSteps } from './RotaSteps';
import { RotaWeek } from './RotaWeek';
import { timeOffOn, type Open } from './rotaOpen';
import editor from '../settings/shared/SettingsEditor.module.css';
import styles from './RotaPlanner.module.css';

// Popups: each downloaded the first time it opens.
const RotaShiftDialog = dynamic(() => import('./RotaDialogs').then((m) => m.RotaShiftDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const ShiftTypesDialog = dynamic(() => import('./RotaDialogs').then((m) => m.ShiftTypesDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const RotaSettingsDialog = dynamic(() => import('./RotaExtras').then((m) => m.RotaSettingsDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const WhatsAppDialog = dynamic(() => import('./RotaExtras').then((m) => m.WhatsAppDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});

/**
 * Team › Rota (`rota.plan`): a week, Monday to Sunday, person by person — tap a day to plan
 * their shift (a shift type, or hours of its own), each person's hours in the week (a warning
 * over the limit), how many are on each day. Above it, where the week stands in one sentence
 * (nothing yet, not published, published, changed since) and the one thing to do next (Copy
 * last week, Publish, Publish changes, Send on WhatsApp); the rest under More. A new week shows
 * three steps. On a phone, one day at a time.
 */
export function RotaPlanner() {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const { showToast } = useToast();
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const [week, setWeek] = useState<string | null>(null);
  const shown = week ?? mondayOf(today);
  const query = useRotaWeek(branch.id, shown);
  const action = useRotaWeekAction();
  const save = useSaveRotaShift();
  const [open, setOpen] = useState<Open>(null);
  const [phoneDay, setPhoneDay] = useState<string | null>(null);

  const failed = (error?: unknown) =>
    showToast(
      isApiError(error, 'shift_type_exists')
        ? t('adminSettings.rota.toast.typeExists')
        : failedMessage(t, error, t('adminSettings.rota.toast.failed')),
      { tone: 'error' },
    );

  if (query.isError && !query.data) {
    return (
      <div className={editor.page}>
        <SettingsNote tone="warn">{t('adminSettings.rota.failed')}</SettingsNote>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('adminSettings.rota.retry')}
        </Button>
      </div>
    );
  }
  const data: RotaWeekResponse | undefined = query.data;
  if (!data) return <SettingsSkeleton label={t('adminSettings.rota.loading')} />;

  const changes = data.shifts.filter((s) => s.changed).length;

  const weekAction = (kind: 'copy' | 'clear' | 'publish') =>
    action.mutate(
      { branchId: branch.id, action: kind, week: data.week },
      {
        onSuccess: (next) => {
          setOpen(null);
          const key =
            kind === 'copy'
              ? copyOutcome(data.shifts.length, next)
              : kind === 'clear'
                ? 'cleared'
                : 'published';
          showToast(
            key === 'copiedOnLeave' || key === 'allOnLeave'
              ? t.plural(`adminSettings.rota.toast.${key}`, next.onLeave ?? 0)
              : t(`adminSettings.rota.toast.${key}`),
            { tone: key === 'nothingToCopy' || key === 'allOnLeave' ? 'info' : 'success' },
          );
          // Published: offer to send each person their week on WhatsApp.
          if (kind === 'publish') setOpen({ kind: 'whatsapp' });
        },
        onError: failed,
      },
    );

  // Where the week stands, in one sentence, and the one thing to do next.
  const stage: 'empty' | 'draft' | 'changed' | 'published' =
    data.shifts.length === 0
      ? 'empty'
      : !data.publishedAt
        ? 'draft'
        : changes > 0
          ? 'changed'
          : 'published';
  const statusText =
    stage === 'changed'
      ? t.plural('adminTeam.rota.status.changed', changes)
      : t(`adminTeam.rota.status.${stage}`);
  const publishedLine =
    data.publishedAt &&
    (data.publishedBy
      ? t('adminSettings.rota.published', {
          date: clock.dateTime(data.publishedAt),
          name: data.publishedBy,
        })
      : t('adminSettings.rota.publishedOn', { date: clock.dateTime(data.publishedAt) }));
  const next =
    stage === 'empty' ? (
      <Button
        size="sm"
        iconStart="copy"
        loading={action.isPending && action.variables?.action === 'copy'}
        onClick={() => weekAction('copy')}
      >
        {t('adminSettings.rota.copy')}
      </Button>
    ) : stage === 'published' ? (
      <Button
        size="sm"
        variant="secondary"
        iconStart="whatsapp"
        onClick={() => setOpen({ kind: 'whatsapp' })}
      >
        {t('adminSettings.rota.whatsapp.button')}
      </Button>
    ) : (
      <Button size="sm" iconStart="check" onClick={() => setOpen({ kind: 'publish' })}>
        {stage === 'changed' ? t('adminTeam.rota.publishChanges') : t('adminSettings.rota.publish')}
      </Button>
    );

  /** More: the things done now and then, each with a line on what it does. */
  const more: {
    key: string;
    icon: 'copy' | 'trash' | 'clock' | 'sliders' | 'whatsapp';
    run: () => void;
    danger?: boolean;
  }[] = [
    ...(stage !== 'empty'
      ? [{ key: 'copy', icon: 'copy' as const, run: () => weekAction('copy') }]
      : []),
    { key: 'types', icon: 'clock', run: () => setOpen({ kind: 'types' }) },
    { key: 'limit', icon: 'sliders', run: () => setOpen({ kind: 'settings' }) },
    ...(data.publishedAt && stage !== 'published' && data.shifts.length > 0
      ? [{ key: 'whatsapp', icon: 'whatsapp' as const, run: () => setOpen({ kind: 'whatsapp' }) }]
      : []),
    ...(data.shifts.length > 0
      ? [
          {
            key: 'clear',
            icon: 'trash' as const,
            run: () => setOpen({ kind: 'clear' }),
            danger: true,
          },
        ]
      : []),
  ];

  return (
    <div className={editor.page}>
      <p className={styles.lead}>{t('adminTeam.rota.lead')}</p>

      <section className={editor.card} aria-labelledby="rota-week">
        <div className={styles.toolbar}>
          <div className={styles.weekNav}>
            <IconButton
              icon="back"
              label={t('adminSettings.rota.prevWeek')}
              variant="raised"
              size="sm"
              onClick={() => setWeek(addDays(data.week, -7))}
            />
            <h2 id="rota-week" className={styles.weekTitle}>
              {t('adminSettings.rota.weekLabel', { date: clock.date(atNoon(data.week)) })}
            </h2>
            <IconButton
              icon="arrow"
              label={t('adminSettings.rota.nextWeek')}
              variant="raised"
              size="sm"
              onClick={() => setWeek(addDays(data.week, 7))}
            />
            {data.week !== mondayOf(today) && (
              <Button size="sm" variant="ghost" onClick={() => setWeek(null)}>
                {t('adminSettings.rota.thisWeek')}
              </Button>
            )}
          </div>
          <div className={styles.actions}>
            {next}
            <Button
              size="sm"
              variant="secondary"
              iconStart="dots"
              onClick={() => setOpen({ kind: 'more' })}
            >
              {t('adminTeam.rota.more')}
            </Button>
          </div>
        </div>
        <p className={styles.statusLine} data-stage={stage}>
          <span className={styles.statusDot} aria-hidden="true" />
          <span>
            <strong>{statusText}</strong>
            {publishedLine && <span className={styles.statusMeta}>{publishedLine}</span>}
          </span>
        </p>

        {data.staff.length === 0 ? (
          <SettingsNote tone="info">{t('adminSettings.rota.noStaff')}</SettingsNote>
        ) : (
          <>
            {stage === 'empty' && (
              <RotaSteps
                hasTypes={data.types.length > 0}
                onTypes={() => setOpen({ kind: 'types' })}
              />
            )}

            <RotaWeek
              data={data}
              today={today}
              phoneDay={phoneDay}
              onPhoneDay={setPhoneDay}
              onOpen={setOpen}
            />
          </>
        )}
      </section>

      {open?.kind === 'shift' && (
        <RotaShiftDialog
          person={open.person}
          day={open.day}
          dayLabel={clock.date(atNoon(open.day))}
          shift={open.shift}
          types={data.types}
          timeOff={timeOffOn(data, open.person.id, open.day)}
          saving={save.isPending}
          onClose={() => setOpen(null)}
          onSave={(body) =>
            save.mutate(
              { branchId: branch.id, body: { ...body, staffId: open.person.id, day: open.day } },
              {
                onSuccess: () => {
                  setOpen(null);
                  showToast(t('adminSettings.rota.toast.saved'), { tone: 'success' });
                },
                onError: failed,
              },
            )
          }
          onRemove={
            open.shift
              ? () =>
                  save.mutate(
                    { branchId: branch.id, remove: open.shift?.id ?? '' },
                    {
                      onSuccess: () => {
                        setOpen(null);
                        showToast(t('adminSettings.rota.toast.removed'), { tone: 'success' });
                      },
                      onError: failed,
                    },
                  )
              : undefined
          }
        />
      )}
      {open?.kind === 'more' && (
        <Dialog
          open
          onClose={() => setOpen(null)}
          presentation="adaptive"
          title={t('adminTeam.rota.moreTitle')}
          className={styles.dialog}
        >
          <OptionsList
            items={more.map((m) => ({
              key: m.key,
              icon: m.icon,
              title: t(`adminTeam.rota.moreItems.${m.key as 'copy'}.title`),
              body: t(`adminTeam.rota.moreItems.${m.key as 'copy'}.body`),
              danger: m.danger,
              onSelect: () => {
                setOpen(null);
                m.run();
              },
            }))}
          />
        </Dialog>
      )}
      {open?.kind === 'settings' && (
        <RotaSettingsDialog
          limit={data.weekHoursLimit}
          onClose={() => setOpen(null)}
          onFailed={failed}
        />
      )}
      {open?.kind === 'whatsapp' && <WhatsAppDialog week={data} onClose={() => setOpen(null)} />}
      {open?.kind === 'types' && (
        <ShiftTypesDialog types={data.types} onClose={() => setOpen(null)} onFailed={failed} />
      )}
      {(open?.kind === 'clear' || open?.kind === 'publish') && (
        <RotaConfirmDialog
          kind={open.kind}
          busy={action.isPending}
          onConfirm={() => weekAction(open.kind === 'clear' ? 'clear' : 'publish')}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
