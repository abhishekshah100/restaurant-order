'use client';

import { useState } from 'react';
import { useBranchMenu } from '@/api/adminDashboard';
import { isApiError } from '@/api/client';
import type { PrepStation, StationsResponse } from '@/api/contracts';
import { failedMessage } from '@/api/formErrors';
import { useContent, useStations } from '@/api/hooks';
import { useAssignStations, useStationChange, type StationChange } from '@/api/mutations';
import { Button, Input, Select, Tag } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { moveItem } from '@/lib/adminMenu';
import { RowButtons } from '../../menu/editor/parts';
import { PlanLimitNote, usePlanRefusal, usePlanRoom } from '../../shell/PlanLimit';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import { SettingsCard, SettingsNote, SettingsSkeleton } from '../shared/SettingsEditor';
import editor from '../shared/SettingsEditor.module.css';
import styles from './StationsManager.module.css';

const NAME_MAX = 40;
const MAX_STATIONS = 30;
const TICKET = /^[A-Za-z0-9]{2,6}$/;

/** A station's tickets by default: KOT for the main kitchen, else its first letter + "OT". */
const defaultTicket = (station: Pick<PrepStation, 'main' | 'name' | 'id'>) =>
  station.main
    ? 'KOT'
    : `${(/^[a-z0-9]/i.exec(station.name.normalize('NFKD'))?.[0] ?? station.id.charAt(0)).toUpperCase()}OT`;

/**
 * Settings › Kitchen stations (plan feature `prepStations`, backend only): the places this branch
 * makes dishes in (the kitchen, a bar, a coffee counter…), added, renamed, put in order and
 * removed, and which station makes each category. The main kitchen is always there and gets
 * everything not sent elsewhere. Every change is saved at once.
 */
export function StationsManager() {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const query = useStations(branch.id);

  if (query.isError) {
    return (
      <div className={editor.page}>
        <SettingsNote tone="warn">{t('adminSettings.stations.failed')}</SettingsNote>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          {t('adminSettings.stations.retry')}
        </Button>
      </div>
    );
  }
  if (!query.data) return <SettingsSkeleton label={t('adminSettings.stations.loading')} />;
  return (
    <div className={editor.page}>
      <header className={editor.head}>
        <h1 className={editor.title}>{t('adminSettings.sections.stations.title')}</h1>
        <p className={editor.subtitle}>{t('adminSettings.stations.subtitle')}</p>
      </header>
      <StationList view={query.data} />
      {query.data.stations.length > 1 && <CategoryStations view={query.data} />}
    </div>
  );
}

/** The stations in order: rename, move, remove (not the main kitchen), and add one. */
function StationList({ view }: { view: StationsResponse }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const change = useStationChange();
  const [editing, setEditing] = useState<{
    id: string;
    name: string;
    /** What its tickets are called; empty for the default. */
    ticket: string;
    tried: boolean;
  } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [addTried, setAddTried] = useState(false);
  const { stations } = view;
  const refusal = usePlanRefusal();
  const room = usePlanRoom('stations', stations.length);
  const full = stations.length >= MAX_STATIONS;
  /** No room on the package (stations over a lowered limit keep working). */
  const blocked = full || !room;

  const ticketError = (ticket: string, except: string) => {
    const tidy = ticket.trim().toUpperCase();
    if (!tidy) return undefined;
    if (!TICKET.test(tidy)) return t('adminSettings.stations.ticketError');
    return stations.some((s) => s.id !== except && s.ticket === tidy)
      ? t('adminSettings.stations.ticketTaken')
      : undefined;
  };
  const taken = (name: string, except?: string) =>
    stations.some((s) => s.id !== except && s.name.toLowerCase() === name.trim().toLowerCase());
  const nameError = (name: string, tried: boolean, except?: string) =>
    taken(name, except)
      ? t('adminSettings.stations.taken')
      : tried && !name.trim()
        ? t('adminSettings.stations.nameError')
        : undefined;

  const run = (next: StationChange, done: () => void, success?: string) =>
    change.mutate(
      { branchId: branch.id, change: next },
      {
        onSuccess: () => {
          done();
          if (success) showToast(success, { tone: 'success' });
        },
        onError: (error) =>
          showToast(
            refusal(error) ??
              (isApiError(error, 'conflict') && error.body?.reason === 'inUse'
                ? t('adminSettings.stations.inUse')
                : isApiError(error, 'conflict') && error.body?.reason === 'tooMany'
                  ? t('adminSettings.stations.full', { max: MAX_STATIONS })
                  : isApiError(error, 'invalid_request') && error.body?.field === 'ticket'
                    ? t(
                        error.body.reason === 'duplicate'
                          ? 'adminSettings.stations.ticketTaken'
                          : 'adminSettings.stations.ticketError',
                      )
                    : isApiError(error, 'invalid_request') && error.body?.reason === 'duplicate'
                      ? t('adminSettings.stations.taken')
                      : failedMessage(t, error, t('adminSettings.stations.saveFailed'))),
            { tone: 'error' },
          ),
      },
    );

  const add = () => {
    setAddTried(true);
    const name = newName.trim();
    if (!name || taken(name)) return;
    run(
      { add: name },
      () => {
        setNewName('');
        setAddTried(false);
      },
      t('adminSettings.stations.added', { name }),
    );
  };

  const rename = () => {
    if (!editing) return;
    const name = editing.name.trim();
    if (!name || taken(name, editing.id) || ticketError(editing.ticket, editing.id)) {
      setEditing({ ...editing, tried: true });
      return;
    }
    const station = stations.find((s) => s.id === editing.id);
    const ticket = editing.ticket.trim().toUpperCase() || null;
    const ticketWas = station?.ticketSet ? (station.ticket ?? null) : null;
    run(
      {
        rename: editing.id,
        ...(name !== station?.name ? { name } : {}),
        ...(ticket !== ticketWas ? { ticket } : {}),
      },
      () => setEditing(null),
    );
  };

  const move = (index: number, by: -1 | 1) =>
    run({ order: moveItem(stations, index, by).map((s) => s.id) }, () => undefined);

  return (
    <SettingsCard
      title={t('adminSettings.stations.listTitle')}
      hint={t('adminSettings.stations.listHint')}
    >
      <ol className={styles.list}>
        {stations.map((station, index) => (
          <li key={station.id} className={styles.row}>
            {editing?.id === station.id ? (
              <div className={styles.rename}>
                <Input
                  id={`station-${station.id}-name`}
                  label={t('adminSettings.stations.name')}
                  hideLabel
                  value={editing.name}
                  maxLength={NAME_MAX}
                  autoFocus
                  error={nameError(editing.name, editing.tried, station.id)}
                  onChange={(event) => setEditing({ ...editing, name: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') rename();
                    if (event.key === 'Escape') setEditing(null);
                  }}
                />
                <Input
                  id={`station-${station.id}-ticket`}
                  label={t('adminSettings.stations.ticket')}
                  hideLabel
                  value={editing.ticket}
                  maxLength={6}
                  placeholder={defaultTicket({ ...station, name: editing.name || station.name })}
                  hint={t('adminSettings.stations.ticketHint')}
                  error={ticketError(editing.ticket, station.id)}
                  onChange={(event) => setEditing({ ...editing, ticket: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') rename();
                    if (event.key === 'Escape') setEditing(null);
                  }}
                />
                <Button size="sm" iconStart="check" loading={change.isPending} onClick={rename}>
                  {t('adminSettings.stations.save')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                  {t('adminSettings.stations.cancel')}
                </Button>
              </div>
            ) : (
              <div className={styles.head}>
                <span className={styles.position}>{index + 1}</span>
                <span className={styles.name}>{station.name}</span>
                {station.main && (
                  <Tag variant="plain" icon={null}>
                    {t('adminSettings.stations.main')}
                  </Tag>
                )}
                {station.ticket && (
                  <span
                    className={styles.ticket}
                    title={t('adminSettings.stations.ticket')}
                    aria-label={`${t('adminSettings.stations.ticket')}: ${station.ticket}`}
                  >
                    {station.ticket}
                  </span>
                )}
                <span className={styles.actions}>
                  <button
                    type="button"
                    className={styles.link}
                    onClick={() =>
                      setEditing({
                        id: station.id,
                        name: station.name,
                        ticket: station.ticketSet ? (station.ticket ?? '') : '',
                        tried: false,
                      })
                    }
                  >
                    {t('adminSettings.stations.rename')}
                  </button>
                  {!station.main && (
                    <button
                      type="button"
                      className={styles.danger}
                      onClick={() => setRemoving(removing === station.id ? null : station.id)}
                    >
                      {t('adminSettings.stations.remove')}
                    </button>
                  )}
                  <RowButtons
                    name={station.name}
                    first={index === 0}
                    last={index === stations.length - 1}
                    onMove={(by) => move(index, by)}
                  />
                </span>
              </div>
            )}
            {removing === station.id && (
              <RemoveConfirm
                station={station}
                main={stations.find((s) => s.main)?.name ?? ''}
                pending={change.isPending}
                onCancel={() => setRemoving(null)}
                onRemove={() =>
                  run(
                    { remove: station.id },
                    () => setRemoving(null),
                    t('adminSettings.stations.removed', { name: station.name }),
                  )
                }
              />
            )}
          </li>
        ))}
      </ol>

      <PlanLimitNote limit="stations" used={stations.length} />
      <div className={styles.add}>
        <label htmlFor="station-new" className={styles.addTitle}>
          {t('adminSettings.stations.addLabel')}
        </label>
        <div className={styles.addRow}>
          <Input
            id="station-new"
            label={t('adminSettings.stations.addLabel')}
            hideLabel
            placeholder={t('adminSettings.stations.addPlaceholder')}
            value={newName}
            maxLength={NAME_MAX}
            disabled={blocked}
            hint={full ? t('adminSettings.stations.full', { max: MAX_STATIONS }) : undefined}
            error={nameError(newName, addTried)}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') add();
            }}
          />
          <Button
            iconStart="plus"
            disabled={blocked}
            loading={change.isPending && !editing && !removing}
            onClick={add}
          >
            {t('adminSettings.stations.add')}
          </Button>
        </div>
      </div>
    </SettingsCard>
  );
}

/** "Remove Bar? Its categories and dishes go back to Kitchen." */
function RemoveConfirm({
  station,
  main,
  pending,
  onCancel,
  onRemove,
}: {
  station: PrepStation;
  /** The main kitchen's name. */
  main: string;
  pending: boolean;
  onCancel: () => void;
  onRemove: () => void;
}) {
  const t = useContent('common');
  return (
    <div className={styles.confirm} role="group" aria-label={station.name}>
      <p className={styles.confirmText}>
        {t('adminSettings.stations.removeBody', { name: station.name, main })}
      </p>
      <div className={styles.confirmButtons}>
        <Button size="sm" variant="secondary" onClick={onCancel}>
          {t('adminSettings.stations.keep')}
        </Button>
        <Button
          size="sm"
          iconStart="trash"
          className={styles.dangerButton}
          loading={pending}
          onClick={onRemove}
        >
          {t('adminSettings.stations.remove')}
        </Button>
      </div>
    </div>
  );
}

/** Which station makes each category (saved at once), and the dishes sent elsewhere. */
function CategoryStations({ view }: { view: StationsResponse }) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const { showToast } = useToast();
  const { menu } = useBranchMenu(region);
  const assign = useAssignStations();
  const main = view.stations.find((s) => s.main);
  const nameOf = (id: string) => view.stations.find((s) => s.id === id)?.name ?? id;

  const save = (body: Parameters<typeof assign.mutate>[0]['body']) =>
    assign.mutate(
      { branchId: branch.id, body },
      {
        onError: (error) =>
          showToast(failedMessage(t, error, t('adminSettings.stations.saveFailed')), {
            tone: 'error',
          }),
      },
    );

  const moved = Object.entries(view.dishes);
  return (
    <SettingsCard
      title={t('adminSettings.stations.makesTitle')}
      hint={t('adminSettings.stations.makesHint')}
    >
      {!menu ? (
        <p className={styles.muted}>{t('adminSettings.stations.loading')}</p>
      ) : menu.categories.length === 0 ? (
        <p className={styles.muted}>{t('adminSettings.stations.noCategories')}</p>
      ) : (
        <ul className={styles.categories}>
          {menu.categories.map((c) => (
            <li key={c.id} className={styles.category}>
              <span className={styles.categoryName}>{c.name}</span>
              <Select
                id={`station-for-${c.id}`}
                label={t('adminSettings.stations.stationFor', { category: c.name })}
                hideLabel
                value={view.categories[c.id] ?? main?.id ?? ''}
                onChange={(event) =>
                  save({
                    categories: {
                      [c.id]: event.target.value === main?.id ? null : event.target.value,
                    },
                  })
                }
              >
                {view.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </li>
          ))}
        </ul>
      )}
      {moved.length > 0 && (
        <div className={styles.moved}>
          <p className={styles.movedTitle}>{t('adminSettings.stations.movedTitle')}</p>
          <ul className={styles.categories}>
            {moved.map(([slug, station]) => (
              <li key={slug} className={styles.category}>
                <span className={styles.categoryName}>
                  {t('adminSettings.stations.movedDish', {
                    dish: menu?.getDish(slug)?.name ?? slug,
                    station: nameOf(station),
                  })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => save({ dishes: { [slug]: null } })}
                >
                  {t('adminSettings.stations.useCategory')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsCard>
  );
}
