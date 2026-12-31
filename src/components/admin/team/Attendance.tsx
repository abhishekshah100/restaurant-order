'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useContent, useShifts } from '@/api/hooks';
import { Button, Chip, EmptyState } from '@/components/ui';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { ADMIN_LINKS } from '@/lib/adminNav';
import {
  attendanceLines,
  needsAttention,
  outMissing,
  rotaInUse,
  totalsByPerson,
} from '@/lib/attendance';
import { groupByDay, parseDayRange, shiftDay, type DayLimits, type DayRange } from '@/lib/dayRange';
import { mondayOf } from '@/lib/rota';
import { DateRangeFilter } from '../DateRangeFilter';
import { SettingsSkeleton } from '../settings/shared/SettingsParts';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { AttendanceAttention } from './AttendanceAttention';
import { AttendancePeople } from './AttendancePeople';
import { AttendanceRow } from './AttendanceRow';
import { FixShiftDialog, type FixTarget } from './FixShiftDialog';
import { useAttendanceExport } from './useAttendanceExport';
import { useDuration } from './useDuration';
import styles from './Attendance.module.css';

/** The server's limits: up to 93 days at a time, back a year. */
const LIMITS: DayLimits = { historyDays: 366, rangeDays: 93 };
const RANGES = ['today', 'week', 'lastWeek', 'month', 'custom'] as const;
type RangeId = (typeof RANGES)[number];

/** The days a quick range covers, from today (the branch's). */
function daysOf(range: Exclude<RangeId, 'custom'>, today: string): DayRange {
  const monday = mondayOf(today);
  if (range === 'today') return { from: today, to: today };
  if (range === 'week') return { from: monday, to: today };
  if (range === 'lastWeek') return { from: shiftDay(monday, -7), to: shiftDay(monday, -1) };
  return { from: `${today.slice(0, 8)}01`, to: today };
}

/**
 * Team › Attendance (`reports.view`, `staff.manage` or `attendance.fix`): who came and when,
 * against the published rota. Today (working now, finished, late, absent, still to come) or a
 * week, last week, this month or days picked (planned against worked hours, by person). What
 * needs a look first (a shift out missing, someone absent); then every shift, one line each:
 * planned, in – out, hours, and one status word. With `attendance.fix`: Fix times on any shift
 * and Add a shift (someone forgot to shift in), each change kept and shown as Edited. Excel.
 */
export function Attendance() {
  const t = useContent('common');
  const router = useRouter();
  const { branch, clock, can } = useAdminWorkspace();
  const canFix = can('attendance.fix');
  const now = useNow(60_000);
  const today = clock.dayKey(now ?? new Date());
  const fromParam = useQueryParam('from');
  const toParam = useQueryParam('to');
  const rangeParam = useQueryParam('range');
  const custom = Boolean(fromParam || toParam);
  const range: RangeId = custom
    ? 'custom'
    : (RANGES.find((r) => r === rangeParam && r !== 'custom') ?? 'today');
  const days: DayRange =
    range === 'custom' ? parseDayRange(fromParam, toParam, today, LIMITS) : daysOf(range, today);
  const query = useShifts(branch.id, days);
  const [person, setPerson] = useState<string | null>(null);
  const [fixing, setFixing] = useState<FixTarget | null>(null);
  const [picking, setPicking] = useState(false);

  const go = (next: RangeId) => {
    setPerson(null);
    if (next === 'custom') {
      setPicking(true);
      return;
    }
    setPicking(false);
    router.replace(
      next === 'today' ? ADMIN_LINKS.attendance : `${ADMIN_LINKS.attendance}?range=${next}`,
      { scroll: false },
    );
  };
  const goDays = (next: DayRange) =>
    router.replace(`${ADMIN_LINKS.attendance}?from=${next.from}&to=${next.to}`, {
      scroll: false,
    });

  const span = useDuration();
  const exportAll = useAttendanceExport(days);
  const onFix = canFix ? setFixing : undefined;

  let content;
  if (query.data) {
    const data = query.data;
    const at = now ?? new Date();
    const inUse = rotaInUse(data);
    const all = attendanceLines(data);
    const lines = person ? all.filter((l) => l.staffId === person) : all;
    const attention = needsAttention(all, at);
    const worked = data.shifts;
    const totals = totalsByPerson(worked, data.missed ?? []);
    const personName = person ? all.find((l) => l.staffId === person)?.name : null;

    const kpis =
      range === 'today'
        ? [
            {
              key: 'working',
              value: worked.filter((s) => !s.endedAt && !outMissing(s, at)).length,
              tone: 'info',
            },
            { key: 'done', value: worked.filter((s) => s.endedAt).length },
            { key: 'late', value: worked.filter((s) => s.lateMinutes).length, tone: 'warn' },
            { key: 'absent', value: data.missed?.length ?? 0, tone: 'err' },
            ...(inUse ? [{ key: 'expected', value: data.expected?.length ?? 0 }] : []),
          ]
        : [
            ...(inUse
              ? [{ key: 'planned', value: span(totals.reduce((m, p) => m + p.plannedMinutes, 0)) }]
              : []),
            { key: 'worked', value: span(totals.reduce((m, p) => m + p.minutes, 0)) },
            { key: 'late', value: worked.filter((s) => s.lateMinutes).length, tone: 'warn' },
            { key: 'absent', value: data.missed?.length ?? 0, tone: 'err' },
          ];

    const byDay = groupByDay(lines, (l) => clock.dayKey(l.at));
    content =
      all.length === 0 ? (
        <EmptyState icon="clock" tone="neutral" title={t('adminTeam.attendance.empty.title')}>
          {t('adminTeam.attendance.empty.body')}
        </EmptyState>
      ) : (
        <>
          <dl className={styles.kpis} aria-label={t('adminTeam.attendance.kpi.label')}>
            {kpis.map((k) => (
              <div
                key={k.key}
                className={styles.kpi}
                data-tone={typeof k.value === 'number' && k.value > 0 ? k.tone : undefined}
              >
                <dt>{t(`adminTeam.attendance.kpi.${k.key as 'working'}`)}</dt>
                <dd>{k.value}</dd>
              </div>
            ))}
          </dl>

          {attention.length > 0 && <AttendanceAttention lines={attention} onFix={onFix} />}

          {range !== 'today' && totals.length > 0 && (
            <AttendancePeople totals={totals} inUse={inUse} person={person} onPerson={setPerson} />
          )}

          <section className={styles.card} aria-labelledby="attendance-list">
            <div className={styles.cardHead}>
              <h2 id="attendance-list" className={styles.cardTitle}>
                {t('adminTeam.attendance.list.title')}
              </h2>
              {personName && (
                <Chip pressed onClick={() => setPerson(null)}>
                  {t('adminTeam.attendance.people.showing', { name: personName })}
                  {' ×'}
                </Chip>
              )}
            </div>
            <div className={styles.listHead} aria-hidden="true">
              <span>{t('adminTeam.attendance.list.columns.person')}</span>
              <span>{t('adminTeam.attendance.list.columns.planned')}</span>
              <span>{t('adminTeam.attendance.list.columns.times')}</span>
              <span>{t('adminTeam.attendance.list.columns.hours')}</span>
              <span>{t('adminTeam.attendance.list.columns.status')}</span>
              <span />
            </div>
            {byDay.map(({ day, items }) => (
              <div key={day} className={styles.day}>
                {range !== 'today' && <h3 className={styles.dayTitle}>{clock.day(day)}</h3>}
                <ul className={styles.list}>
                  {items.map((l) => (
                    <AttendanceRow
                      key={l.key}
                      line={l}
                      data={data}
                      inUse={inUse}
                      now={now}
                      onFix={onFix}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </>
      );
  } else if (query.isError) {
    content = (
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('adminTeam.attendance.failed')}
        actions={
          <Button iconStart="refresh" onClick={() => void query.refetch()}>
            {t('adminTeam.attendance.retry')}
          </Button>
        }
      />
    );
  } else {
    content = <SettingsSkeleton label={t('adminTeam.attendance.loading')} />;
  }

  return (
    <div className={styles.page}>
      <p className={styles.lead}>
        {canFix ? t('adminTeam.attendance.leadFix') : t('adminTeam.attendance.lead')}
      </p>
      <div className={styles.toolbar}>
        <div
          className={styles.ranges}
          role="group"
          aria-label={t('adminTeam.attendance.ranges.label')}
        >
          {RANGES.map((r) => (
            <Chip
              key={r}
              pressed={range === r || (r === 'custom' && picking && range !== 'custom')}
              onClick={() => go(r)}
            >
              {t(`adminTeam.attendance.ranges.${r}`)}
            </Chip>
          ))}
        </div>
        <div className={styles.tools}>
          {query.data && (
            <Button
              size="sm"
              variant="secondary"
              iconStart="list"
              onClick={() => query.data && exportAll(query.data)}
            >
              {t('adminTeam.attendance.export')}
            </Button>
          )}
          {canFix && (
            <Button size="sm" iconStart="plus" onClick={() => setFixing({ kind: 'add' })}>
              {t('adminTeam.attendance.add')}
            </Button>
          )}
        </div>
      </div>
      {(range === 'custom' || picking) && (
        <DateRangeFilter
          id="attendance-days"
          range={days}
          today={today}
          limits={LIMITS}
          onChange={goDays}
        />
      )}
      {content}
      {fixing && (
        <FixShiftDialog
          target={fixing}
          people={query.data?.people ?? []}
          onClose={() => setFixing(null)}
        />
      )}
    </div>
  );
}
