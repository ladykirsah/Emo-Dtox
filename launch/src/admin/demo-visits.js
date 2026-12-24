// Sample numbers for the preview. None of them are real.
globalThis.demoResults = async (days) => {
  const part = days / 30;
  const n = (x) => Math.round(x * part);
  const day = (back) => new Date(Date.now() + 7 * 3600e3 - back * 864e5).toISOString().slice(0, 10);
  const wave = [9, 14, 12, 17, 21, 26, 19, 11, 13, 16, 15, 22, 30, 24];
  return {
    days, from: day(days - 1), to: day(0), keepDays: 180, url: "https://example.com/", people: n(412), before: n(355),
    steps: [412, 168, 61, 34, 22, 9].map(n),
    real: { bookings: n(12), money: n(12) * 1590000 },
    daily: Array.from({ length: days }, (_, i) => ({ day: day(days - 1 - i), visits: wave[i % 14] + (i % 5) })),
    sources: [["facebook", 148, 58, 3], ["search", 97, 47, 3], ["instagram", 71, 27, 1], ["line", 38, 21, 2], ["direct", 34, 10, 0], ["tiktok", 16, 3, 0], ["other", 8, 2, 0]].map(([source, ...x]) => ({ source, people: n(x[0]), started: n(x[1]), booked: n(x[2]) })),
    sites: [{ site: "blog.example", people: n(5) }, { site: "forum.example", people: n(3) }],
    campaigns: [["ปล่อยวางปีใหม่", "facebook", 64, 2], ["ig-bio", "instagram", 52, 1], ["line-dec", "line", 31, 2]].map(([campaign, source, a, b]) => ({ campaign, source, people: n(a), started: 0, booked: n(b) })),
    marks: Object.entries({ "see:about": 338, "see:release": 291, "see:process": 247, "see:who": 232, "see:outcome": 214, "see:coach": 226, "see:price": 203, "see:faq": 181, "see:start": 168, "click:register": 94, "click:line": 27, "click:phone": 6, "click:email": 3 }).map(([what, x]) => ({ what, people: n(x) })),
    devices: [["phone", 337], ["computer", 61], ["tablet", 14]].map(([device, x]) => ({ device, people: n(x) })),
    langs: [["th", 381], ["en", 31]].map(([lang, x]) => ({ lang, people: n(x) })),
  };
};
