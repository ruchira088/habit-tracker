import type { Habit } from "../models/Habit";
export function localDay(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}
const formats = new Map<string, Intl.DateTimeFormat>();
export function format(day: string, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let formatter = formats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: "UTC",
    });
    formats.set(key, formatter);
  }
  return formatter.format(new Date(day));
}
export function streak(days: Habit["days"], today: string) {
  let day = days[today] ? today : shift(today, -1),
    n = 0;
  while (days[day]) {
    n++;
    day = shift(day, -1);
  }
  return n;
}
export function calendar(today: string, weeks: number) {
  const first = shift(today, -new Date(today).getUTCDay() - 7 * (weeks - 1));
  return Array.from({ length: weeks * 7 }, (_, i) => shift(first, i));
}
export function samples(today: string): Habit[] {
  let seed = 47;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  return ["Morning run", "Read a book", "Meditation"].map((name, i) => {
    const days: Habit["days"] = {};
    for (let n = 0; n < 365; n++) {
      const run = [12, 7, 21][i]!;
      if ((n === 0 && i !== 1) || n === run + (i === 1 ? 0 : 1)) continue;
      if (
        n <= run ||
        random() < 0.56 + 0.2 * Math.sin(n / 17 + i * 2) + i * 0.055
      )
        days[shift(today, -n)] = 1 + Math.floor(random() * 4);
    }
    return { id: crypto.randomUUID(), name, days, color: i, icon: i };
  });
}

// Compare the same weekdays, even when the week spans a year boundary.
export function reductionWeek(days: Habit["days"], today: string) {
  const offset = (new Date(today).getUTCDay() + 6) % 7;
  const start = shift(today, -offset);
  let current = 0,
    previous = 0;
  for (let i = 0; i <= offset; i++) {
    current += days[shift(start, i)] ?? 0;
    previous += days[shift(start, i - 7)] ?? 0;
  }
  return { current, previous, start, end: shift(start, 6) };
}

// Keep the latest two weeks comparable on every day of the week.
export function reductionSample(today: string): Habit {
  const days: Habit["days"] = {};
  const { start } = reductionWeek(days, today);
  let seed = 83;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 364; n >= 0; n--) {
    const date = shift(today, -n);
    if (date >= shift(start, -7)) break;
    const age = n / 365;
    if (random() < 0.42 + age * 0.5)
      days[date] = 1 + Math.floor(random() * age * 4);
  }
  for (const [offset, count] of [
    [-7, 2],
    [-5, 1],
    [-3, 1],
    [-1, 1],
    [0, 1],
    [3, 1],
  ] as const) {
    const date = shift(start, offset);
    if (date <= today) days[date] = count;
  }
  return {
    id: crypto.randomUUID(),
    name: "Sugary drinks",
    icon: 4,
    color: 4,
    weeklyLimit: 3,
    days,
  };
}
