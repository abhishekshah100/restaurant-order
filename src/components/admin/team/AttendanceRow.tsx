import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import {
  outMissing,
  statusesOf,
  type AttendanceLine,
  type AttendanceStatus,
} from '@/lib/attendance';
import { cx } from '@/lib/cx';
import type { ShiftListResponse } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { FixTarget } from './FixShiftDialog';
import { useAttendanceText } from './useAttendanceText';
import styles from './Attendance.module.css';

/** A status's colour. */
const TONE: Record<AttendanceStatus, 'ok' | 'warn' | 'err' | 'info' | 'plain'> = {
  working: 'info',
  outMissing: 'err',
  absent: 'err',
  expected: 'plain',
  late: 'warn',
  leftEarly: 'warn',
  extra: 'plain',
  unplanned: 'plain',
  onTime: 'ok',
};

/** One line: who, planned, in – out, hours, status, and Fix times / Add shift. */
export function AttendanceRow({
  line,
  data,
  inUse,
  now,
  onFix,
}: {
  line: AttendanceLine;
  data: ShiftListResponse;
  /** The rota is in use: someone not on it is unplanned. */
  inUse: boolean;
  now: Date | null;
  /** Opens Fix times or Add a shift; left out: not allowed. */
  onFix: ((target: FixTarget) => void) | undefined;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const { span, plannedSpan, statusText } = useAttendanceText();
  const at = now ?? new Date();
  const statuses = statusesOf(line, at, inUse);
  const role = data.people?.find((p) => p.id === line.staffId)?.role;
  let planned: string | null = null;
  let times: string | null = null;
  let hours: string | null = null;
  let action: FixTarget | null = null;
  let edited: string | null = null;
  if (line.kind === 'worked') {
    const s = line.shift;
    planned = s.planned ? plannedSpan(s.planned) : null;
    const missing = outMissing(s, at);
    times = s.endedAt
      ? t('adminTeam.attendance.span', {
          from: clock.time(s.startedAt),
          to: missing ? '?' : clock.time(s.endedAt),
        })
      : t('adminTeam.attendance.inOnly', { from: clock.time(s.startedAt) });
    if (s.endedAt && !missing && clock.dayKey(s.endedAt) !== clock.dayKey(s.startedAt)) {
      times = `${times} (${t('adminTeam.attendance.nextDay')})`;
    }
    hours = missing ? '–' : span(s.minutes);
    action = { kind: 'fix', shift: s };
    const last = s.fixes?.at(-1);
    if (last) {
      edited = last.by
        ? t('adminTeam.attendance.editedBy', { name: last.by })
        : t('adminTeam.attendance.edited');
    }
  } else if (line.kind === 'absent') {
    planned = plannedSpan(line.missed.planned);
    action = { kind: 'add', staffId: line.staffId, planned: line.missed.planned };
  } else {
    planned = plannedSpan(line.planned.planned);
  }
  const main = statuses[0];
  return (
    <li className={cx(styles.row, main && styles[`row_${TONE[main]}`])}>
      <span className={styles.who}>
        <span className={styles.name}>{line.name}</span>
        {role && <span className={styles.role}>{role}</span>}
      </span>
      <span className={styles.cellPlanned}>
        <span className={styles.cellLabel}>{t('adminTeam.attendance.list.columns.planned')}</span>
        {planned ?? <span className={styles.muted}>{t('adminTeam.attendance.notPlanned')}</span>}
      </span>
      <span className={styles.cellTimes}>
        <span className={styles.cellLabel}>{t('adminTeam.attendance.list.columns.times')}</span>
        {times ?? '–'}
      </span>
      <span className={styles.cellHours}>
        <span className={styles.cellLabel}>{t('adminTeam.attendance.list.columns.hours')}</span>
        {hours ?? '–'}
      </span>
      <span className={styles.statuses}>
        {statuses.map((st) => (
          <span key={st} className={styles.status} data-tone={TONE[st]}>
            {statusText(st, line)}
          </span>
        ))}
        {edited && (
          <span className={styles.edited} title={edited}>
            <Icon name="pencil" size="xs" />
            {t('adminTeam.attendance.edited')}
          </span>
        )}
      </span>
      <span className={styles.action}>
        {onFix && action && (
          <Button
            size="sm"
            variant={main === 'outMissing' || main === 'absent' ? 'primary' : 'secondary'}
            iconStart={action.kind === 'fix' ? 'pencil' : 'plus'}
            onClick={() => onFix(action)}
          >
            {action.kind === 'fix'
              ? t('adminTeam.attendance.fixTimes')
              : t('adminTeam.attendance.addShift')}
          </Button>
        )}
      </span>
    </li>
  );
}
