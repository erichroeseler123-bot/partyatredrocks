import type { CanonicalRedRocksBookingShow } from "@/lib/shows/redRocksBookingCatalog";

export type CalendarMonthKey = {
  year: number;
  month: number; // 1-12
};

export type CalendarDayCell = {
  dateKey: string;
  day: number;
  weekday: number; // 0 (Sun) - 6 (Sat)
};

export type SeasonMonthSummary = {
  year: number;
  month: number; // 1-12
  monthKey: string; // YYYY-MM
  shortLabel: string;
  fullLabel: string;
  count: number;
};

const MONTH_FULL_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const CALENDAR_WEEKDAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

export function parseDateKeyParts(dateKey: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateKey || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function toDateKey(year: number, month: number, day: number): string {
  const yyyy = String(year).padStart(4, "0");
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function toMonthKey(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function shiftCalendarMonth(year: number, month: number, deltaMonths: number): CalendarMonthKey {
  const zeroBased = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function formatCalendarMonthHeading(year: number, month: number): string {
  const name = MONTH_FULL_NAMES[month - 1] ?? "";
  return `${name} ${year}`;
}

export function formatCalendarShortMonth(year: number, month: number, includeYear = false): string {
  const name = MONTH_SHORT_NAMES[month - 1] ?? "";
  return includeYear ? `${name} '${String(year).slice(-2)}` : name;
}

export function buildCalendarMonthGrid(year: number, month: number): Array<CalendarDayCell | null> {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<CalendarDayCell | null> = [];

  for (let i = 0; i < firstWeekday; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push({
      dateKey: toDateKey(year, month, day),
      day,
      weekday: (firstWeekday + day - 1) % 7,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return cells;
}

export function groupShowsByDateKey(
  catalog: CanonicalRedRocksBookingShow[]
): Map<string, CanonicalRedRocksBookingShow[]> {
  const map = new Map<string, CanonicalRedRocksBookingShow[]>();
  for (const show of catalog) {
    const existing = map.get(show.dateKey);
    if (existing) {
      existing.push(show);
    } else {
      map.set(show.dateKey, [show]);
    }
  }
  return map;
}

export function buildUpcomingSeasonMonths(
  catalog: CanonicalRedRocksBookingShow[],
  todayDateKey: string
): SeasonMonthSummary[] {
  const counts = new Map<string, { year: number; month: number; count: number }>();

  for (const show of catalog) {
    if (show.isPastShow || show.dateKey < todayDateKey) continue;
    const parts = parseDateKeyParts(show.dateKey);
    if (!parts) continue;
    const key = toMonthKey(parts.year, parts.month);
    const prev = counts.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(key, { year: parts.year, month: parts.month, count: 1 });
    }
  }

  const entries = Array.from(counts.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, val]) => val);

  const distinctYears = new Set(entries.map((e) => e.year));
  const includeYear = distinctYears.size > 1;

  return entries.map((e) => ({
    year: e.year,
    month: e.month,
    monthKey: toMonthKey(e.year, e.month),
    shortLabel: formatCalendarShortMonth(e.year, e.month, includeYear),
    fullLabel: formatCalendarMonthHeading(e.year, e.month),
    count: e.count,
  }));
}

export function resolveInitialCalendarMonth(
  selectedDateKey: string,
  catalog: CanonicalRedRocksBookingShow[],
  todayDateKey: string
): CalendarMonthKey {
  const selectedParts = parseDateKeyParts(selectedDateKey);
  if (selectedParts) {
    return { year: selectedParts.year, month: selectedParts.month };
  }

  const nextUpcoming = catalog.find((show) => !show.isPastShow && show.dateKey >= todayDateKey);
  if (nextUpcoming) {
    const upcomingParts = parseDateKeyParts(nextUpcoming.dateKey);
    if (upcomingParts) {
      return { year: upcomingParts.year, month: upcomingParts.month };
    }
  }

  const todayParts = parseDateKeyParts(todayDateKey);
  if (todayParts) {
    return { year: todayParts.year, month: todayParts.month };
  }

  return { year: 2027, month: 3 };
}
