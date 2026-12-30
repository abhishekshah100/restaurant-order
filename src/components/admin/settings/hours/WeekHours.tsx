'use client';

import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Chip } from '@/components/ui';
import { onOpenDays, sameEveryDay } from '@/lib/branchSettings';
import { WEEKDAYS, type Session, type Weekday, type WeekSessions } from '@/types/branch';
import { SettingsNote, ToggleRow } from '../shared/SettingsEditor';
import { SessionsEditor, WeekEditor } from './SessionsEditor';
import styles from './OpeningHoursEditor.module.css';

/**
 * A week of hours: the branch's, or takeaway's or delivery's own. While its open days are alike,
 * "Same hours every day" is on: their times once, and which days are open. Switched off, or when
 * they differ, each day on its own (WeekEditor). Switched on while they differ, every open day
 * takes the first one's hours, and says so; off again, each has its own back.
 */
export function WeekHours({
  value,
  saved,
  onChange,
  idPrefix,
  today,
  starts,
}: {
  value: WeekSessions;
  /** As saved; null when the week itself is new. */
  saved: WeekSessions | null;
  onChange: (next: WeekSessions) => void;
  /** Unique per week on the page: input ids are built on it. */
  idPrefix: string;
  /** The branch's day of the week now, tagged Today; null until known. */
  today: Weekday | null;
  /** The sessions a day opens with while no other day is open. */
  starts: Session[];
}) {
  const t = useContent('common');
  const [each, setEach] = useState(() => !sameEveryDay(value));
  /** The days made alike by the switch, and as they were. */
  const [made, setMade] = useState<{ alike: WeekSessions; before: WeekSessions } | null>(null);
  const asSaved = value === saved ? saved : null;
  const [seen, setSeen] = useState(asSaved);
  // Saved, discarded or read again: shown the way it is now. Never changes while it's edited.
  if (seen !== asSaved) {
    setSeen(asSaved);
    if (asSaved) {
      setEach(!sameEveryDay(asSaved));
      setMade(null);
    }
  }
  const same = !each && sameEveryDay(value);

  const nameOf = (day: Weekday) => t(`adminSettings.hours.days.${day}`);
  const first = WEEKDAYS.find((d) => value[d].length > 0);
  /** What every open day has, or the first of them. */
  const hours = first ? value[first] : starts;

  const turn = (on: boolean) => {
    setEach(!on);
    setMade(null);
    if (on && !sameEveryDay(value)) {
      const alike = onOpenDays(value, hours);
      setMade({ alike, before: value });
      onChange(alike);
    }
    if (!on && made?.alike === value) onChange(made.before);
  };

  return (
    <>
      <ToggleRow
        plain
        id={`${idPrefix}-same`}
        label={t('adminSettings.hours.same')}
        hint={t(`adminSettings.hours.${same ? 'sameOn' : 'sameOff'}`)}
        checked={same}
        onChange={turn}
      />
      {same ? (
        <>
          {first && made?.alike === value && (
            <SettingsNote>{t('adminSettings.hours.madeSame', { day: nameOf(first) })}</SettingsNote>
          )}
          {first ? (
            <SessionsEditor
              everyDay
              sessions={hours}
              onChange={(sessions) => onChange(onOpenDays(value, sessions))}
              idPrefix={idPrefix}
              dayName={t('adminSettings.hours.everyDays')}
            />
          ) : (
            <p className={styles.empty}>{t('adminSettings.hours.noDays')}</p>
          )}
          <fieldset className={styles.openDays}>
            <legend>{t('adminSettings.hours.openDays')}</legend>
            <div>
              {WEEKDAYS.map((day) => (
                <Chip
                  key={day}
                  pressed={value[day].length > 0}
                  aria-label={nameOf(day)}
                  onClick={() => onChange({ ...value, [day]: value[day].length > 0 ? [] : hours })}
                >
                  {nameOf(day).slice(0, 3)}
                </Chip>
              ))}
            </div>
          </fieldset>
        </>
      ) : (
        <>
          {first && (
            <Button
              variant="secondary"
              size="sm"
              iconStart="swap"
              className={styles.copyAll}
              onClick={() =>
                onChange(Object.fromEntries(WEEKDAYS.map((d) => [d, hours])) as WeekSessions)
              }
            >
              {t('adminSettings.hours.copyAll', { day: nameOf(first) })}
            </Button>
          )}
          <WeekEditor
            value={value}
            onChange={onChange}
            idPrefix={idPrefix}
            today={today}
            opening={() => hours}
          />
        </>
      )}
    </>
  );
}
