// Every date and time on the site is Bangkok time, which is always UTC+7.
export const bangkokDay = (now, plus = 0) => new Date(now + 7 * 3600e3 + plus * 864e5).toISOString().slice(0, 10);

// The days and times the coach works, without the ones already booked on the site.
export function openTimes({ openDays, times, daysAhead, noticeDays }, now, booked) {
  const taken = new Set(booked.map(({ day, time }) => day + " " + time));
  const days = [];
  for (let i = noticeDays; i <= daysAhead; i++) {
    const day = bangkokDay(now, i);
    if (!openDays.includes(new Date(day + "T00:00:00Z").getUTCDay())) continue;
    const left = times.filter((t) => !taken.has(day + " " + t));
    if (left.length) days.push({ day, times: left });
  }
  return days;
}
