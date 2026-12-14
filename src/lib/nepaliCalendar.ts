/*
 * The Nepali calendar (Bikram Sambat) for dates on screen in branches that show it (Settings ›
 * Branch details › Dates shown in). Behind the screens every day stays an English calendar day
 * ("2025-12-14"): only what's shown changes.
 *
 * The same month table as restaurant-backend › src/lib/nepali-calendar.ts (invoices and the
 * financial year): BS 2075 to 2090 (14 April 2018 to April 2034), from nepali-date-converter
 * 3.4.2 (MIT). Change both together; extend them before 2090 BS.
 */

export interface NepaliDate {
  year: number;
  /** 1 Baisakh … 12 Chaitra. */
  month: number;
  day: number;
}

const FIRST_YEAR = 2075;
/** 1 Baisakh 2075 BS, as a UTC calendar day. */
const FIRST_DAY_UTC = Date.UTC(2018, 3, 14);
const DAY_MS = 86_400_000;

/** Days in each month (Baisakh first), by year from FIRST_YEAR. */
const MONTHS: readonly (readonly number[])[] = [
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2075
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2076
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2077
  [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30], // 2078
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2079
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2080
  [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2081
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2082
  [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2083
  [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], // 2084
  [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2085
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2086
  [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], // 2087
  [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], // 2088
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2089
  [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], // 2090
];

/** The last Nepali year the table knows. */
export const LAST_NEPALI_YEAR = FIRST_YEAR + MONTHS.length - 1;

/**
 * The Nepali date of an English calendar day ("2025-07-17" → 2082-04-01). Throws outside the
 * table's years.
 */
export function toNepaliDate(dayKey: string): NepaliDate {
  const [y, m, d] = dayKey.split('-').map(Number) as [number, number, number];
  let days = Math.round((Date.UTC(y, m - 1, d) - FIRST_DAY_UTC) / DAY_MS);
  if (days < 0) throw new RangeError(`${dayKey} is before ${FIRST_YEAR} BS`);
  for (const [index, months] of MONTHS.entries()) {
    for (const [monthIndex, length] of months.entries()) {
      if (days < length) return { year: FIRST_YEAR + index, month: monthIndex + 1, day: days + 1 };
      days -= length;
    }
  }
  throw new RangeError(`${dayKey} is after ${LAST_NEPALI_YEAR} BS`);
}

/** "2082-04-01". */
export const formatNepaliDate = (date: NepaliDate) =>
  `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;

/**
 * The English calendar day ("2026-07-17") of a Nepali date (2083-04-01): the other way round.
 * Throws outside the table's years, or for a day its month doesn't have.
 */
export function fromNepaliDate({ year, month, day }: NepaliDate): string {
  const months = MONTHS[year - FIRST_YEAR];
  const length = months?.[month - 1];
  if (!months || !length || day < 1 || day > length) {
    throw new RangeError(`${formatNepaliDate({ year, month, day })} isn't in the table`);
  }
  let days = day - 1;
  for (const yearMonths of MONTHS.slice(0, year - FIRST_YEAR)) {
    days += yearMonths.reduce((sum, n) => sum + n, 0);
  }
  days += months.slice(0, month - 1).reduce((sum, n) => sum + n, 0);
  return new Date(FIRST_DAY_UTC + days * DAY_MS).toISOString().slice(0, 10);
}

/** The months as written in English letters, Baisakh first (proper names, not translated). */
export const NEPALI_MONTHS = [
  'Baisakh',
  'Jestha',
  'Asar',
  'Shrawan',
  'Bhadra',
  'Asoj',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

/**
 * An English calendar day ("2025-12-14") as the Nepali date written out ("29 Mangsir 2082"); null
 * outside the table's years (the caller shows the English date instead).
 */
export function nepaliDayText(dayKey: string): string | null {
  try {
    const { year, month, day } = toNepaliDate(dayKey);
    return `${day} ${NEPALI_MONTHS[month - 1]} ${year}`;
  } catch {
    return null;
  }
}

/** Days in a Nepali month (Baisakh = 1); throws outside the table's years. */
export function nepaliMonthLength(year: number, month: number): number {
  const length = MONTHS[year - FIRST_YEAR]?.[month - 1];
  if (!length) throw new RangeError(`${year}-${month} BS isn't in the table`);
  return length;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The Nepali month ("2082-08") of an English calendar day ("2025-12-14"). */
export const nepaliMonthOf = (dayKey: string): string => {
  const { year, month } = toNepaliDate(dayKey);
  return `${year}-${pad(month)}`;
};

const monthParts = (month: string) => {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return { year, month: number };
};

/** A Nepali month's name for a calendar: "2082-08" → "Mangsir 2082". */
export const nepaliMonthName = (month: string): string => {
  const m = monthParts(month);
  return `${NEPALI_MONTHS[m.month - 1] ?? ''} ${m.year}`;
};

/** The Nepali month before or after one: "2082-12" + 1 → "2083-01". */
export const addNepaliMonths = (month: string, months: number): string => {
  const m = monthParts(month);
  const index = m.year * 12 + (m.month - 1) + months;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
};

/** A Nepali month's days as English calendar days ("2082-08" → "2025-11-17", …). */
export function nepaliMonthDays(month: string): string[] {
  const m = monthParts(month);
  const first = fromNepaliDate({ year: m.year, month: m.month, day: 1 });
  const at = Date.parse(first);
  return Array.from({ length: nepaliMonthLength(m.year, m.month) }, (_, i) =>
    new Date(at + i * DAY_MS).toISOString().slice(0, 10),
  );
}

/** A day's Nepali date as parts: "2025-12-14" → { day: '28', month: 'Mangsir', year: '2082' }. */
export function nepaliDayParts(dayKey: string): { day: string; month: string; year: string } {
  const { year, month, day } = toNepaliDate(dayKey);
  return { day: String(day), month: NEPALI_MONTHS[month - 1] ?? '', year: String(year) };
}

/** Whether the table knows this English calendar day. */
export const inNepaliTable = (dayKey: string): boolean => nepaliDayText(dayKey) !== null;

/** The first and last English calendar days the table knows (a date picker's widest range). */
export const NEPALI_RANGE = {
  min: fromNepaliDate({ year: FIRST_YEAR, month: 1, day: 1 }),
  max: fromNepaliDate({ year: LAST_NEPALI_YEAR, month: 12, day: MONTHS.at(-1)?.[11] ?? 30 }),
} as const;
