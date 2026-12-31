import { useContent } from '@/api/hooks';
import { attendanceLines, rotaInUse, statusesOf, type AttendanceLine } from '@/lib/attendance';
import type { DayRange } from '@/lib/dayRange';
import { downloadXlsx, toXlsx } from '@/lib/xlsx';
import type { ShiftListResponse } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useAttendanceText } from './useAttendanceText';

/** The days' attendance as an Excel file, oldest first. */
export function useAttendanceExport(days: DayRange) {
  const t = useContent('common');
  const { clock, filePrefix } = useAdminWorkspace();
  const { statusText } = useAttendanceText();
  return (data: ShiftListResponse) => {
    const c = (key: Parameters<typeof t>[0]) => t(key);
    const lines = [...attendanceLines(data)].reverse().filter((l) => l.kind !== 'expected');
    const inUse = rotaInUse(data);
    const at = new Date();
    const workbook = toXlsx(
      t('adminTeam.tabs.attendance'),
      lines,
      [
        c('adminSettings.shifts.columns.name'),
        c('adminSettings.shifts.columns.plannedStart'),
        c('adminSettings.shifts.columns.plannedEnd'),
        c('adminSettings.shifts.columns.start'),
        c('adminSettings.shifts.columns.end'),
        c('adminSettings.shifts.columns.hours'),
        c('adminTeam.attendance.columns.status'),
        c('adminSettings.shifts.columns.lateMinutes'),
        c('adminSettings.shifts.columns.earlyMinutes'),
        c('adminSettings.shifts.columns.extraMinutes'),
        c('adminSettings.shifts.columns.orders'),
        c('adminSettings.shifts.columns.collected'),
        c('adminSettings.shifts.columns.tips'),
        c('adminTeam.attendance.columns.fixed'),
      ],
      (l: AttendanceLine) => {
        const status = statusesOf(l, at, inUse)
          .map((st) => statusText(st, l))
          .join(', ');
        if (l.kind !== 'worked') {
          const p = l.kind === 'absent' ? l.missed.planned : l.planned.planned;
          return [
            l.name,
            clock.dateTime(p.startsAt),
            clock.dateTime(p.endsAt),
            '',
            '',
            0,
            status,
            '',
            '',
            '',
            0,
            0,
            0,
            '',
          ];
        }
        const s = l.shift;
        const last = s.fixes?.at(-1);
        return [
          s.staff.name,
          s.planned ? clock.dateTime(s.planned.startsAt) : '',
          s.planned ? clock.dateTime(s.planned.endsAt) : '',
          clock.dateTime(s.startedAt),
          s.endedAt ? clock.dateTime(s.endedAt) : '',
          Math.round((s.minutes / 60) * 100) / 100,
          status,
          s.lateMinutes ?? '',
          s.leftEarlyMinutes ?? '',
          s.extraMinutes ?? '',
          s.ordersTaken,
          s.collected,
          s.tips,
          last
            ? `${t(`adminTeam.attendance.fix.reasons.${last.reason}`)} · ${last.by ?? ''} · ${clock.dateTime(last.at)}`
            : '',
        ];
      },
    );
    downloadXlsx(
      workbook,
      t('adminTeam.attendance.exportFile', {
        branch: filePrefix,
        date: days.from === days.to ? days.from : `${days.from}_${days.to}`,
      }),
    );
  };
}
