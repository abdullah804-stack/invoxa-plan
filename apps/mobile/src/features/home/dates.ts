/**
 * The small date phrases Home uses. Month keys are `YYYY-MM`, matching the
 * strings the report endpoints group by, so a month is looked up, never guessed.
 */

/** "14 Dec", or "14 Dec 2027" when the date is not in the current year. */
export function shortDate(iso: string | null | undefined, today = new Date()): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  const sameYear = year === today.getFullYear();
  const text = date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  return sameYear ? text : `${text} ${year}`;
}

/** The `YYYY-MM` a date falls in. */
export function monthKeyOf(iso: string): string {
  return iso.slice(0, 7);
}

/** The month `delta` months away from a `YYYY-MM` key. */
export function shiftMonthKey(key: string, delta: number): string {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const shifted = new Date(Date.UTC(year, month - 1 + delta, 1));
  return shifted.toISOString().slice(0, 7);
}

/** Whole days from one `YYYY-MM-DD` date to another; negative when `to` is past. */
export function daysBetween(from: string, to: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const parse = (iso: string): number => {
    const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((parse(to) - parse(from)) / 86_400_000);
}

/**
 * True while the month still has days left. A month that is only partly over
 * must not read as a fall in income: there is simply more time to collect.
 */
export function isMonthPartlyThrough(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day < daysInMonth;
}

/** How an overdue or upcoming due date reads, in days. */
export function daysPhrase(days: number): string {
  if (days < -1) return `${Math.abs(days)} days overdue`;
  if (days === -1) return '1 day overdue';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}
