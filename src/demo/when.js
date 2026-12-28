// Days for the demo's sample data. Everything hangs off today, so the demo looks current whenever it is opened.
const ZONE = 'America/New_York';
export const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const weekday = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
export const nextWorkday = (d) => { while ([0, 6].includes(weekday(d))) d = addDays(d, 1); return d; };
export const workdays = (d, n) => { const step = Math.sign(n); for (let k = Math.abs(n); k > 0;) { d = addDays(d, step); if (![0, 6].includes(weekday(d))) k--; } return d; };
export const monday = (d) => addDays(d, -((weekday(d) + 6) % 7));
export const addMonths = (d, n) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1, 12)).toISOString().slice(0, 10); };
// "2026-12-28", "08:15" -> the moment that is 8:15 AM in Lake Wylie.
export function at(day, time = '09:00') {
  const guess = new Date(`${day}T${time}:00Z`);
  const there = new Date(guess.toLocaleString('en-US', { timeZone: ZONE })), utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() + (utc - there)).toISOString();
}
