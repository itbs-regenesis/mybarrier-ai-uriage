/** Date strings are Asia/Jakarta calendar days; `addDays` 1 gives the exclusive end of an inclusive `to`. */
export function jakartaDay(d: string, addDays = 0): Date {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, day + addDays) - 7 * 3600_000);
}
