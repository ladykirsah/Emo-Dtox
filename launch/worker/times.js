// Every date and time on the site is Bangkok time, which is always UTC+7.
export const bangkokDay = (now, plus = 0) => new Date(now + 7 * 3600e3 + plus * 864e5).toISOString().slice(0, 10);

const minutes = (time) => +time.slice(0, 2) * 60 + +time.slice(3);
export const clash = (a, b, { length, gap }) => Math.abs(minutes(a) - minutes(b)) < length + gap;

// The start times of one day, before looking at bookings: the usual hours, unless it is a day off.
// A single time that the coach opened or closed by hand always wins.
export function plannedTimes({ openDays, times, off = [], slots = [] }, day) {
  const works = openDays.includes(new Date(day + "T00:00:00Z").getUTCDay()) && !off.some(({ first, last }) => first <= day && day <= last);
  const set = new Set(works ? times : []);
  for (const slot of slots) if (slot.day === day) slot.open ? set.add(slot.time) : set.delete(slot.time);
  return [...set].sort();
}

// The days and times the coach works, without the ones that are too soon, that run into a booking on the site,
// or that fall on a day which is already full.
export function openTimes(rules, now, booked) {
  const days = [];
  for (let i = rules.noticeDays; i <= rules.daysAhead; i++) {
    const day = bangkokDay(now, i);
    const taken = booked.filter((b) => b.day === day);
    if (rules.perDay && taken.length >= rules.perDay) continue;
    const left = plannedTimes(rules, day).filter((t) => Date.parse(`${day}T${t}:00+07:00`) > now + rules.noticeDays * 864e5 && !taken.some((b) => clash(b.time, t, rules)));
    if (left.length) days.push({ day, times: left });
  }
  return days;
}
