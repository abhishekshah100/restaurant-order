import { useContent } from '@/api/hooks';
import { Chip } from '@/components/ui';
import { dayParts } from '@/lib/clock';
import { cx } from '@/lib/cx';
import { coverageByDay, minutesByPerson } from '@/lib/rota';
import type { RotaPerson, RotaWeekResponse } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { RotaCell } from './RotaCell';
import { RotaTotal } from './RotaTotal';
import { timeOffOn, type Open } from './rotaOpen';
import { useDuration } from './useDuration';
import styles from './RotaPlanner.module.css';

/** The week person by person: a table on tablets and desktops, one day at a time on a phone. */
export function RotaWeek({
  data,
  today,
  phoneDay,
  onPhoneDay,
  onOpen,
}: {
  data: RotaWeekResponse;
  today: string;
  /** The day picked on a phone, if one was. */
  phoneDay: string | null;
  onPhoneDay: (day: string) => void;
  onOpen: (open: Open) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const hours = useDuration();
  const totals = minutesByPerson(data.shifts);
  const coverage = coverageByDay(data.shifts, data.days);
  const activeDay =
    phoneDay && data.days.includes(phoneDay)
      ? phoneDay
      : (data.days.find((d) => d === today) ?? data.days[0] ?? data.week);
  // "Mon 15", the day in the branch's calendar ("Mon 29" in Mangsir).
  const dayLabel = (day: string) => {
    const p = dayParts(day, clock.calendar);
    return `${p.weekday} ${p.day}`;
  };
  const cell = (person: RotaPerson, day: string) => {
    const shift = data.shifts.find((s) => s.staffId === person.id && s.day === day);
    return (
      <RotaCell
        person={person}
        day={day}
        shift={shift}
        type={data.types.find((ty) => ty.id === shift?.typeId)}
        off={timeOffOn(data, person.id, day)}
        onOpen={onOpen}
      />
    );
  };
  const total = (person: RotaPerson) => (
    <RotaTotal minutes={totals.get(person.id) ?? 0} limit={data.weekHoursLimit} />
  );

  return (
    <>
      {/* Tablet and desktop: the whole week. */}
      <div className={styles.gridWrap}>
        <table className={styles.grid}>
          <thead>
            <tr>
              <th scope="col" className={styles.personHead}>
                {t('adminSettings.rota.person')}
              </th>
              {data.days.map((day) => (
                <th
                  key={day}
                  scope="col"
                  className={cx(styles.dayHead, day === today && styles.today)}
                >
                  {dayLabel(day)}
                </th>
              ))}
              <th scope="col" className={styles.totalHead}>
                {t('adminSettings.rota.total')}
              </th>
            </tr>
          </thead>
          <tbody>
            {data.staff.map((person) => (
              <tr key={person.id}>
                <th scope="row" className={styles.person}>
                  <span className={styles.personName}>{person.name}</span>
                  <span className={styles.personRole}>{person.role}</span>
                </th>
                {data.days.map((day) => (
                  <td key={day} className={cx(styles.cell, day === today && styles.today)}>
                    {cell(person, day)}
                  </td>
                ))}
                <td className={styles.totalCell}>{total(person)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={styles.person}>
                {t('adminSettings.rota.coverage')}
              </th>
              {coverage.map((c) => (
                <td key={c.day} className={cx(styles.coverage, c.people === 0 && styles.gap)}>
                  <span>
                    {c.people === 0
                      ? t('adminSettings.rota.nobody')
                      : t.plural('adminSettings.rota.people', c.people)}
                  </span>
                  {c.minutes > 0 && (
                    <span className={styles.coverageHours}>{hours(c.minutes)}</span>
                  )}
                </td>
              ))}
              <td className={styles.totalCell}>
                {hours(data.shifts.reduce((sum, s) => sum + s.minutes, 0))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Phone: one day at a time. */}
      <div className={styles.phone}>
        <div
          className={styles.dayChips}
          role="group"
          aria-label={t('adminSettings.rota.dayPicker')}
        >
          {coverage.map((c) => (
            <Chip
              key={c.day}
              pressed={c.day === activeDay}
              count={c.people}
              onClick={() => onPhoneDay(c.day)}
            >
              {dayLabel(c.day)}
            </Chip>
          ))}
        </div>
        <ul className={styles.dayList}>
          {data.staff.map((person) => (
            <li key={person.id} className={styles.dayRow}>
              <span className={styles.person}>
                <span className={styles.personName}>{person.name}</span>
                <span className={styles.personRole}>
                  {person.role} · {t('adminSettings.rota.total')}: {total(person)}
                </span>
              </span>
              <span className={styles.dayCell}>{cell(person, activeDay)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
