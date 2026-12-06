export interface PatternEntry { date: string; severity: number | null }

// Date-only values are calendar days, never instants in the browser's timezone.
export function weekdayForDate(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function summarizeWeekday<T extends PatternEntry>(records: T[], day: number) {
  const matches = records.filter(record => weekdayForDate(record.date) === day);
  const scores = matches.flatMap(record => record.severity === null ? [] : [record.severity]);
  return { matches, count: matches.length, scored: scores.length, mean: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null };
}
