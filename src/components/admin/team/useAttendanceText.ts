import { useContent } from '@/api/hooks';
import type { AttendanceLine, AttendanceStatus } from '@/lib/attendance';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useDuration } from './useDuration';

/** Attendance in words: a length of time, planned hours, and a line's status. */
export function useAttendanceText() {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const span = useDuration();
  const plannedSpan = (p: { startsAt: string; endsAt: string }) =>
    t('adminTeam.attendance.span', { from: clock.time(p.startsAt), to: clock.time(p.endsAt) });

  const statusText = (status: AttendanceStatus, line: AttendanceLine) => {
    if (line.kind === 'expected') {
      return t('adminTeam.attendance.status.expected', {
        time: clock.time(line.planned.planned.startsAt),
      });
    }
    if (line.kind === 'worked') {
      const s = line.shift;
      if (status === 'late')
        return t('adminTeam.attendance.status.late', { time: span(s.lateMinutes ?? 0) });
      if (status === 'leftEarly') {
        return t('adminTeam.attendance.status.leftEarly', { time: span(s.leftEarlyMinutes ?? 0) });
      }
      if (status === 'extra')
        return t('adminTeam.attendance.status.extra', { time: span(s.extraMinutes ?? 0) });
    }
    return t(`adminTeam.attendance.status.${status}`);
  };
  return { span, plannedSpan, statusText };
}
