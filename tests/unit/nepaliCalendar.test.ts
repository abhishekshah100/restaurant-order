import { describe, expect, it } from 'vitest';
import { createClock, fileDay } from '@/lib/clock';
import { fromNepaliDate, nepaliDayText, toNepaliDate } from '@/lib/nepaliCalendar';
import {
  addMonths,
  dayParts,
  monthName,
  monthOf,
  monthsLater,
  monthWeeks,
} from '@/lib/reservations';
import { axisDay, rangeText, salesPresets, shortDay, trendBuckets } from '@/lib/salesReport';
import { testBranch } from '../apiState';

describe('Nepali calendar', () => {
  it('knows the New Years and Shrawan the backend was checked against', () => {
    expect(toNepaliDate('2023-04-14')).toEqual({ year: 2080, month: 1, day: 1 });
    expect(toNepaliDate('2024-04-13')).toEqual({ year: 2081, month: 1, day: 1 });
    expect(toNepaliDate('2025-04-14')).toEqual({ year: 2082, month: 1, day: 1 });
    expect(toNepaliDate('2024-07-16')).toEqual({ year: 2081, month: 4, day: 1 });
  });

  it('goes back and forth for every day it knows', () => {
    let day = '2018-04-14';
    while (day < '2034-04-01') {
      expect(fromNepaliDate(toNepaliDate(day))).toBe(day);
      const next = new Date(`${day}T12:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      day = next.toISOString().slice(0, 10);
    }
  });

  it('writes a day out, and nothing outside the table', () => {
    expect(nepaliDayText('2024-07-16')).toBe('1 Shrawan 2081');
    expect(nepaliDayText('2017-01-01')).toBeNull();
    expect(nepaliDayText('2040-01-01')).toBeNull();
  });
});

describe('clock in a branch showing the Nepali calendar', () => {
  const nepali = createClock({ ...testBranch('ktm-thamel'), calendar: 'bs' });
  const english = createClock({ ...testBranch('ktm-thamel'), calendar: 'ad' });

  it("dates in the branch's own day", () => {
    // 18:20 UTC on 15 July 2024 is already 16 July (1 Shrawan) in Nepal.
    expect(nepali.date('2024-07-15T18:20:00Z')).toBe('1 Shrawan 2081');
    expect(nepali.day('2024-07-16')).toBe('1 Shrawan 2081');
    expect(nepali.dateTime('2024-07-15T18:20:00Z')).toBe('1 Shrawan 2081, 12:05 AM');
    expect(english.day('2024-07-16')).toBe('16 Jul 2024');
  });

  it('keeps English calendar days behind the screens', () => {
    expect(nepali.dayKey('2024-07-15T18:20:00Z')).toBe('2024-07-16');
  });

  it('falls back to the English date outside the table', () => {
    expect(nepali.day('2040-01-01')).toBe('1 Jan 2040');
  });
});

describe('screens in the Nepali calendar (BS2)', () => {
  // 1 Shrawan 2081 BS was Tuesday 16 July 2024; Shrawan 2081 had 32 days.
  it('lays out a Nepali month, Sunday first, with English days behind it', () => {
    expect(monthOf('2024-07-16', 'bs')).toBe('2081-04');
    expect(monthOf('2024-07-15', 'bs')).toBe('2081-03');
    expect(monthName('2081-04', 'bs')).toBe('Shrawan 2081');
    const weeks = monthWeeks('2081-04', 'bs');
    expect(weeks[0]?.slice(0, 3)).toEqual([null, null, '2024-07-16']);
    const days = weeks.flat().filter(Boolean);
    expect(days).toHaveLength(32);
    expect(days.at(-1)).toBe('2024-08-16');
  });

  it('moves by Nepali months, keeping the day where the month has it', () => {
    expect(addMonths('2081-12', 1, 'bs')).toBe('2082-01');
    expect(addMonths('2081-01', -1, 'bs')).toBe('2080-12');
    // 32 Shrawan → Bhadra has 31 days: its last, 31 Bhadra (16 Sep 2024).
    expect(monthsLater('2024-08-16', 1, 'bs')).toBe('2024-09-16');
    expect(monthsLater('2024-07-16', -1, 'bs')).toBe('2024-06-15');
    // English months as before: 31 Jan → 28 Feb.
    expect(monthsLater('2027-01-31', 1)).toBe('2027-02-28');
  });

  it('writes day chips, short days, ranges and chart labels in Nepali days', () => {
    expect(dayParts('2024-07-16', 'bs')).toEqual({ weekday: 'Tue', day: '1', month: 'Shrawan' });
    expect(shortDay('2024-07-16', 'bs')).toBe('Tue 1 Shrawan');
    expect(shortDay('2024-07-16')).toBe('Tue 16 Jul');
    expect(rangeText('2024-07-16', '2024-07-20', 'bs')).toBe('1–5 Shrawan 2081');
    expect(rangeText('2024-07-10', '2024-07-20', 'bs')).toBe('26 Asar – 5 Shrawan 2081');
    expect(axisDay('2024-07-16', 'day', false, 'bs')).toBe('1 Shrawan');
    expect(axisDay('2024-07-17', 'day', false, 'bs')).toBe('2');
    expect(axisDay('2024-07-17', 'month', false, 'bs')).toBe('Shrawan');
    expect(axisDay('2024-07-17', 'month', false)).toBe('Jul');
  });

  it('gives the clock a day without its year', () => {
    const nepali = createClock({ ...testBranch('ktm-thamel'), calendar: 'bs' });
    expect(nepali.calendar).toBe('bs');
    expect(nepali.dayMonth('2024-07-16')).toBe('1 Shrawan');
    expect(createClock(testBranch()).dayMonth('2024-07-16')).toBe('16 Jul');
  });
});

describe('files and sales months in the Nepali calendar (BS4)', () => {
  it("writes Excel days in the branch's one calendar", () => {
    const nepali = createClock({ ...testBranch('ktm-thamel'), calendar: 'bs' });
    const english = createClock(testBranch('ktm-thamel'));
    expect(fileDay(nepali, '2024-07-16')).toBe('1 Shrawan 2081');
    expect(fileDay(english, '2024-07-16')).toBe('2024-07-16');
  });

  it('starts This month and Last month on the 1st of Nepali months', () => {
    const range = (calendar: 'ad' | 'bs', key: string) =>
      salesPresets('2024-07-20', undefined, calendar).find((p) => p.key === key)?.range;
    expect(range('bs', 'thisMonth')).toEqual({ from: '2024-07-16', to: '2024-07-20' });
    expect(range('bs', 'lastMonth')).toEqual({
      from: fromNepaliDate({ year: 2081, month: 3, day: 1 }),
      to: '2024-07-15',
    });
    expect(range('ad', 'thisMonth')).toEqual({ from: '2024-07-01', to: '2024-07-20' });
    expect(range('ad', 'lastMonth')).toEqual({ from: '2024-06-01', to: '2024-06-30' });
  });

  it('groups a long span by Nepali months', () => {
    const days = ['2024-07-14', '2024-07-15', '2024-07-16', '2024-07-17'].map((day) => ({
      day,
      orders: 1,
      netSales: 10,
    }));
    expect(trendBuckets(days, 'month', 'bs').map((b) => [b.from, b.to, b.netSales])).toEqual([
      ['2024-07-14', '2024-07-15', 20],
      ['2024-07-16', '2024-07-17', 20],
    ]);
    expect(trendBuckets(days, 'month')).toHaveLength(1);
  });
});
