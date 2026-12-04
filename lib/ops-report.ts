// Printable operations report helpers. Calendar days are plain "YYYY-MM-DD"
// in the ORGANIZATION's timezone (the server's), never the browser's.

/** The calendar day ("YYYY-MM-DD") an instant falls on in the given timezone. */
export function dayOfInstant(iso: string, timeZone: string): string {
  const date = new Date(iso);
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Keeps only rows whose timestamp falls on `day`, oldest first (a printed log reads top to bottom). */
export function rowsOnDay<T>(rows: T[], day: string, timeZone: string, pick: (row: T) => string): T[] {
  return rows
    .filter((row) => dayOfInstant(pick(row), timeZone) === day)
    .sort((a, b) => new Date(pick(a)).getTime() - new Date(pick(b)).getTime());
}

/** "9:41 AM" in the organization's timezone. */
export function reportTime(iso: string, timeZone: string): string {
  try {
    return new Date(iso).toLocaleTimeString(undefined, { timeZone, hour: 'numeric', minute: '2-digit' });
  } catch {
    return new Date(iso).toLocaleTimeString();
  }
}

/** "Saturday, December 5, 2026" for a plain calendar day. */
export function reportDayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });
}
