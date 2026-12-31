import { useContent } from '@/api/hooks';
import { totalsByPerson } from '@/lib/attendance';
import { useDuration } from './useDuration';
import styles from './Attendance.module.css';

/** Planned against worked hours, person by person; a tap on a name shows only their shifts. */
export function AttendancePeople({
  totals,
  inUse,
  person,
  onPerson,
}: {
  totals: ReturnType<typeof totalsByPerson>;
  /** The rota is in use: planned hours show. */
  inUse: boolean;
  /** The person whose shifts are listed now. */
  person: string | null;
  onPerson: (person: string | null) => void;
}) {
  const t = useContent('common');
  const span = useDuration();
  return (
    <section className={styles.card} aria-labelledby="attendance-people">
      <div className={styles.cardHead}>
        <h2 id="attendance-people" className={styles.cardTitle}>
          {t('adminTeam.attendance.people.title')}
        </h2>
        <p className={styles.cardHint}>{t('adminTeam.attendance.people.hint')}</p>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('adminTeam.attendance.people.name')}</th>
              <th scope="col">{t('adminTeam.attendance.people.shifts')}</th>
              {inUse && <th scope="col">{t('adminTeam.attendance.people.planned')}</th>}
              <th scope="col">{t('adminTeam.attendance.people.worked')}</th>
              <th scope="col">{t('adminTeam.attendance.people.late')}</th>
              <th scope="col">{t('adminTeam.attendance.people.absent')}</th>
            </tr>
          </thead>
          <tbody>
            {totals.map((p) => (
              <tr key={p.id} data-picked={person === p.id || undefined}>
                <th scope="row">
                  <button
                    type="button"
                    className={styles.personLink}
                    aria-pressed={person === p.id}
                    onClick={() => onPerson(person === p.id ? null : p.id)}
                  >
                    {p.name}
                  </button>
                </th>
                <td>{p.shifts}</td>
                {inUse && <td>{p.plannedMinutes > 0 ? span(p.plannedMinutes) : '–'}</td>}
                <td>{span(p.minutes)}</td>
                <td className={p.late > 0 ? styles.warn : undefined}>{p.late}</td>
                <td className={p.missed > 0 ? styles.err : undefined}>{p.missed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
