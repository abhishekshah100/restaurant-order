import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import type { AttendanceLine } from '@/lib/attendance';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { FixTarget } from './FixShiftDialog';
import styles from './Attendance.module.css';

/** What needs a look first: a shift out missing, someone absent. */
export function AttendanceAttention({
  lines,
  onFix,
}: {
  lines: AttendanceLine[];
  /** Opens Fix times or Add a shift; left out: not allowed. */
  onFix: ((target: FixTarget) => void) | undefined;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  return (
    <section className={styles.attention} aria-labelledby="attendance-attention">
      <h2 id="attendance-attention" className={styles.attentionTitle}>
        <Icon name="alert" size="sm" />
        {t('adminTeam.attendance.attention.title')}
        <span className={styles.count}>{lines.length}</span>
      </h2>
      <ul className={styles.attentionList}>
        {lines.map((l) => (
          <li key={l.key} className={styles.attentionRow}>
            <span className={styles.attentionText}>
              <strong>{l.name}</strong>
              <span>
                {l.kind === 'worked'
                  ? l.shift.autoClosed && l.shift.endedAt
                    ? t('adminTeam.attendance.attention.auto', {
                        time: clock.dateTime(l.shift.endedAt),
                      })
                    : t('adminTeam.attendance.attention.long', {
                        time: clock.dateTime(l.shift.startedAt),
                      })
                  : l.kind === 'absent'
                    ? `${clock.date(l.missed.planned.startsAt)} · ${t(
                        'adminTeam.attendance.attention.absent',
                        {
                          from: clock.time(l.missed.planned.startsAt),
                          to: clock.time(l.missed.planned.endsAt),
                        },
                      )}`
                    : ''}
              </span>
            </span>
            {onFix && (
              <Button
                size="sm"
                iconStart={l.kind === 'worked' ? 'pencil' : 'plus'}
                onClick={() =>
                  onFix(
                    l.kind === 'worked'
                      ? { kind: 'fix', shift: l.shift }
                      : l.kind === 'absent'
                        ? { kind: 'add', staffId: l.staffId, planned: l.missed.planned }
                        : { kind: 'add' },
                  )
                }
              >
                {l.kind === 'worked'
                  ? t('adminTeam.attendance.fixTimes')
                  : t('adminTeam.attendance.addShift')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
