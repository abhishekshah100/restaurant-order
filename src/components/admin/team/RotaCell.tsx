import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { atNoon } from '@/lib/dayRange';
import { overnight, spanLabel } from '@/lib/rota';
import type { RotaPerson, RotaShift, ShiftType } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { timeOffOn, type Open } from './rotaOpen';
import styles from './RotaPlanner.module.css';
import tones from './shiftTones.module.css';

/** Someone's day in the rota: their shift, their time off, or a plus to plan one. */
export function RotaCell({
  person,
  day,
  shift,
  type,
  off,
  onOpen,
}: {
  person: RotaPerson;
  day: string;
  shift: RotaShift | undefined;
  type: ShiftType | undefined;
  /** Time off covering the day. */
  off: ReturnType<typeof timeOffOn>;
  onOpen: (open: Open) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const label = { name: person.name, day: clock.date(atNoon(day)) };
  if (!shift) {
    return (
      <button
        type="button"
        className={styles.empty}
        aria-label={
          off
            ? `${t('adminSettings.rota.add', label)} (${t(`adminSettings.rota.timeOff.${off.status === 'approved' ? 'approved' : 'pending'}`)})`
            : t('adminSettings.rota.add', label)
        }
        data-off={off?.status}
        onClick={() => onOpen({ kind: 'shift', person, day })}
      >
        {off ? (
          <span className={styles.offLabel}>
            {t(`adminSettings.rota.timeOff.${off.status === 'approved' ? 'approved' : 'pending'}`)}
          </span>
        ) : (
          <Icon name="plus" size="xs" />
        )}
      </button>
    );
  }
  const time = spanLabel(shift.startsAt, shift.endsAt);
  const marked = Boolean(shift.note || shift.swappedFrom || shift.changed);
  return (
    <button
      type="button"
      className={cx(
        styles.shift,
        tones[type?.color ?? 'none'],
        off?.status === 'approved' && styles.clash,
      )}
      aria-label={[
        t('adminSettings.rota.edit', { ...label, time }),
        overnight(shift.startsAt, shift.endsAt) && t('adminSettings.rota.overnight'),
        shift.note,
        shift.swappedFrom && t('adminSettings.rota.swappedFrom', { name: shift.swappedFrom }),
        shift.changed && t('adminSettings.rota.changed'),
      ]
        .filter(Boolean)
        .join('. ')}
      title={
        [
          shift.note,
          shift.swappedFrom && t('adminSettings.rota.swappedFrom', { name: shift.swappedFrom }),
          shift.changed && t('adminSettings.rota.changed'),
        ]
          .filter(Boolean)
          .join(' · ') || undefined
      }
      onClick={() => onOpen({ kind: 'shift', person, day, shift })}
    >
      {/* Small marks (the words are in the box's name and on opening it). */}
      <span className={styles.marks} aria-hidden="true">
        {shift.note && <Icon name="msg" size="xs" />}
        {shift.swappedFrom && <Icon name="swap" size="xs" />}
        {shift.changed && <span className={styles.changedDot} />}
      </span>
      {type && (
        <span className={cx(styles.shiftName, marked && styles.withMarks)}>{type.name}</span>
      )}
      <span className={cx(styles.shiftTime, !type && marked && styles.withMarks)}>
        {time}
        {overnight(shift.startsAt, shift.endsAt) && ' ⁺¹'}
      </span>
      {off?.status === 'approved' && (
        <span className={styles.clashNote}>{t('adminSettings.rota.timeOff.clash')}</span>
      )}
    </button>
  );
}
