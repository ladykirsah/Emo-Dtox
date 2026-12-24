// The preview's pretend server. Every person here is made up, and nothing leaves the page.
{
  const day = (n) => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  const at = (d, time) => Date.parse(`${d}T${time}:00+07:00`);
  const PRICE = 1590000;
  const uuid = () => crypto.randomUUID();
  const pay = (amount, method = "promptpay", ago = 5) => ({ id: uuid(), amount, method, at: new Date(Date.now() - ago * 864e5).toISOString() });
  // Sundays are closed, so the sample appointments avoid them.
  const open = (n) => (new Date(day(n) + "T00:00:00Z").getUTCDay() === 0 ? open(n + 1) : n);
  let phones = 0;
  const person = (first, status, n, time, more = {}) => {
    const paid = more.payments ?? [pay(PRICE)];
    return { id: uuid(), status, first, last: "ตัวอย่าง", phone: "08000000" + String(++phones).padStart(2, "0"), email: "sample@example.com", message: "", lang: "th", slip: 0, total: PRICE, by_hand: 0, payments: paid, refunds: [], nudged: null, reminded: 0, day: n === null ? null : day(open(n)), time, in_calendar: 1, created_at: new Date(Date.now() - 5 * 864e5).toISOString(), ...more };
  };
  const bookings = [
    person("มะลิ", "confirmed", 1, "10:00", { message: "สะดวกคุยทางโทรศัพท์ช่วงเย็น" }),
    person("ดาว", "confirmed", 2, "13:30", { payments: [pay(500000)] }),
    person("Sam", "confirmed", 4, "10:00", { last: "Sample", lang: "en", payments: [pay(PRICE, "card")] }),
    person("น้ำ", "confirmed", 5, "17:00", { payments: [pay(500000), pay(1090000, "transfer")], by_hand: 1 }),
    person("ใบบัว", "paid", null, null),
    person("ตะวัน", "started", null, null, { payments: [], wants: { day: day(open(3)), time: "17:00" }, held: true }),
    person("ปลา", "started", null, null, { payments: [], wants: { day: day(open(2)), time: "10:00" }, held: false }),
    person("ฟ้า", "cancelled", 6, "13:30", { refunds: [{ amount: PRICE, state: "requires_action", answer_by: day(40) }] }),
    person("ฝน", "cancelled", 7, "10:00", { refunds: [{ amount: PRICE, state: "failed", reason: "unknown" }] }),
    person("แพร", "confirmed", null, null, { day: day(-6), time: "13:30", payments: [pay(PRICE, "card", 12)] }),
    person("แพร", "confirmed", null, null, { day: day(-48), time: "10:00", phone: "0800000010", payments: [pay(PRICE, "promptpay", 55)], created_at: new Date(Date.now() - 56 * 864e5).toISOString() }),
  ];
  const sum = (list) => list.reduce((n, x) => n + x.amount, 0);
  const shown = ({ message, ...b }) => {
    const paid = sum(b.payments);
    const owed = b.status === "confirmed" ? b.total - paid : 0;
    return { ...b, said: message ? 1 : 0, paid, owed, left: paid - sum(b.refunds.filter((r) => r.state !== "failed")), due: owed && b.day ? at(b.day, b.time) - 864e5 : null, link: paid || b.by_hand ? "https://example.com/bill#sample" : null };
  };

  const me = { email: "coach@example.com", role: "owner" };
  const hours = { openDays: [1, 2, 3, 4, 5, 6], times: ["10:00", "13:30", "17:00"] };
  let off = [{ id: uuid(), first: day(12), last: day(14), note: "พักผ่อน" }];
  let slots = [];
  let sessions = [
    { id: uuid(), name: "iPhone, Safari", place: "Bangkok, TH", seen: Date.now(), here: true },
    { id: uuid(), name: "Mac, Chrome", place: "Bangkok, TH", seen: Date.now() - 12 * 60e3, here: false },
  ];
  const people = [{ email: me.email, role: "owner", always: true }, { email: "manager@example.com", role: "manager" }];
  const activity = [];
  const log = (what, detail = null, b = null, who = me.email, ago = 0) => activity.unshift({ at: new Date(Date.now() - ago).toISOString(), who, what, detail, booking: b?.id ?? null, first: b?.first ?? null, last: b?.last ?? null });
  log("in-new", "Mac, Chrome, Bangkok, TH", null, "manager@example.com", 27 * 3600e3);
  log("move", null, bookings[2], "manager@example.com", 26 * 3600e3);
  log("message", null, bookings[0], me.email, 5 * 3600e3);
  log("in", "iPhone, Safari, Bangkok, TH", null, me.email, 60e3);

  const minutes = (x) => +x.slice(0, 2) * 60 + +x.slice(3);
  const near = (a, b) => Math.abs(minutes(a) - minutes(b)) < 210;
  const booked = (d) => bookings.filter((b) => b.day === d && b.status !== "cancelled").concat(bookings.filter((b) => b.held && b.wants.day === d).map((b) => ({ ...b, ...b.wants })));
  const planned = (d) => {
    const works = hours.openDays.includes(new Date(d + "T00:00:00Z").getUTCDay()) && !off.some((o) => o.first <= d && d <= o.last);
    const set = new Set(works ? hours.times : []);
    for (const s of slots) if (s.day === d) s.open ? set.add(s.time) : set.delete(s.time);
    return [...set].sort();
  };
  const free = (d, me_) => planned(d).filter((x) => at(d, x) > Date.now() && !booked(d).some((b) => b.id !== me_ && near(b.time, x)));
  const plan = () => ({
    ...hours, off, length: 180, gap: 30, clients: { notice: 1, ahead: 30 }, google: true,
    days: Array.from({ length: 367 }, (_, n) => {
      const d = day(n);
      const who = booked(d);
      const all = [...new Set([...hours.times, ...planned(d), ...slots.filter((s) => s.day === d).map((s) => s.time), ...who.map((b) => b.time)])].sort();
      return {
        day: d,
        off: off.find((o) => o.first <= d && d <= o.last)?.id ?? null,
        times: all.map((time) => {
          const b = who.find((x) => x.time === time);
          if (b) return { time, state: b.held ? "held" : "booked", booking: b.id, first: b.first, last: b.last };
          return { time, state: at(d, time) <= Date.now() ? "past" : free(d).includes(time) ? "open" : planned(d).includes(time) ? "busy" : "closed" };
        }),
      };
    }),
  });
  // Notes, money, emails and the website.
  const notes = new Map([["0800000001", "มาโดยรถยนต์ ขอที่จอดรถ"], ["0800000003", "Call before arriving"]]);
  const mailOn = { soon: true, balance: true };
  const moneyRows = () =>
    bookings.flatMap((b) => [
      ...b.payments.map((x) => ({ ...x, kind: "in", state: "succeeded" })),
      ...b.refunds.filter((r) => r.state !== "failed").map((r) => ({ ...r, kind: "back", method: b.payments.at(-1).method, at: r.at ?? new Date(Date.now() - 864e5).toISOString() })),
    ].map((r) => ({ ...r, booking: b.id, first: b.first, last: b.last }))).sort((a, b) => a.at.localeCompare(b.at));
  let form = structuredClone(demoStart.form);
  const versions = [];
  const publish = (next, restored) => {
    form = structuredClone(next);
    versions.unshift({ id: versions.length + 1, at: new Date().toISOString(), who: me.email, restored, form });
    log(restored === null ? "site" : "site-back");
  };
  const sample = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"><rect width="300" height="420" fill="#f3e8dc"/><rect x="24" y="40" width="190" height="70" rx="16" fill="#fff"/><rect x="24" y="126" width="230" height="110" rx="16" fill="#fff"/><text x="150" y="330" text-anchor="middle" font-size="26" fill="#5b3a4e">Sample</text></svg>');
  const pictures = new Map([["review-one", sample], ["review-two", sample]]);
  globalThis.demoPicture = (name) => pictures.get(name);
  let reviews = [
    { id: "review-one", kind: "review", allowed_at: day(-20), allowed_how: "line", shown: 1 },
    { id: "review-two", kind: "review", allowed_at: null, allowed_how: null, shown: 0 },
  ];
  const aboutReview = (method, id, data) => {
    const r = reviews.find((x) => x.id === id);
    if (method === "DELETE") {
      reviews = reviews.filter((x) => x !== r);
      return log("review-erase");
    }
    if (data.allowed) {
      if (data.allowed > day(0)) stop("permission");
      Object.assign(r, { allowed_at: data.allowed, allowed_how: data.how });
      log("review-allowed");
    }
    if (data.shown && !r.allowed_at) stop("permission");
    r.shown = +data.shown;
    log(data.shown ? "review-on" : "review-off");
  };
  const picture = (kind, file) => {
    const id = uuid();
    pictures.set(id, URL.createObjectURL(file));
    if (kind === "review") reviews.push({ id, kind, allowed_at: null, allowed_how: null, shown: 0 });
    log(kind + "-add");
    return { id };
  };
  const stop = (reason) => {
    throw new Error(reason);
  };

  const answers = {
    "GET me": () => ({ ...me, left: 30 * 60e3, longest: 12 * 3600e3 }),
    "POST still": () => ({}),
    "POST out": () => ({}),
    "POST out-everywhere": () => ({}),
    "GET security": () => ({ sessions, people, activity }),
    "GET bookings": () => ({ bookings: bookings.map(shown), role: me.role, calendar: true, payment: "stripe", price: form.price * 100, keep: 30, reminds: mailOn.soon }),
    "GET clients": () => ({ notes: [...notes].map(([phone, note]) => ({ phone, note })), most: 200 }),
    "PUT clients": ({ phone, note }) => {
      note.trim() ? notes.set(phone, note.trim()) : notes.delete(phone);
      log(note.trim() ? "note" : "note-off", null, bookings.findLast((b) => b.phone === phone));
    },
    "DELETE clients": ({ phone }) => {
      for (const b of bookings.filter((x) => x.phone === phone)) one["DELETE "](b);
      notes.delete(phone);
    },
    "GET money": ({ month }) => {
      const rows = moneyRows();
      const of = (kind, m) => sum(rows.filter((r) => r.kind === kind && r.at.slice(0, 7) === m));
      const months = [...new Set(rows.map((r) => r.at.slice(0, 7)))].sort().reverse();
      return { month, rows: rows.filter((r) => r.at.slice(0, 7) === month), kept: [], months: months.map((m) => ({ month: m, received: of("in", m), returned: of("back", m) })) };
    },
    "GET money/file": ({ from, to }) => (log("money-file", `${from} ${to}`), new Blob([""], { type: "text/csv" })),
    "GET emails": () => ({ ready: true, on: mailOn, samples: demoStart.mails }),
    "PUT emails": (on) => {
      Object.assign(mailOn, on);
      log("emails", JSON.stringify(on));
    },
    "POST emails/sample": () => ({}),
    "GET site": () => ({ version: versions[0]?.id ?? 0, form, start: demoStart.form, versions, reviews, withSite: {}, hours: 24, stripe: true, live: false }),
    "PUT site": ({ form: wanted }) => {
      const { trouble, clean } = demoCheck(wanted, { live: false, pictures: [...pictures.keys(), ...demoStart.form.certificates.map((c) => c.picture)], year: new Date().getFullYear() });
      if (trouble) stop(trouble);
      publish(clean, null);
    },
    "POST site/restore": ({ id }) => publish(id ? versions.find((v) => v.id === id).form : demoStart.form, id),
    "GET calendar": plan,
    "GET times": () => ({ days: Array.from({ length: 367 }, (_, n) => ({ day: day(n), times: free(day(n)) })).filter((d) => d.times.length) }),
    "POST calendar/hours": (data) => {
      const times = [...data.times].sort();
      if (!times.length) stop("times");
      if (times.some((x, i) => i && near(x, times[i - 1]))) stop("too-close");
      Object.assign(hours, { openDays: data.openDays, times });
      log("hours", JSON.stringify(hours));
    },
    "POST calendar/slot": ({ day: d, time, open: on }) => {
      if (on && [...planned(d), ...booked(d).map((b) => b.time)].some((x) => x !== time && near(x, time))) stop("too-close");
      slots = slots.filter((s) => s.day !== d || s.time !== time).concat({ day: d, time, open: on });
      log(on ? "slot-open" : "slot-close", `${d} ${time}`);
    },
    "POST calendar/off": ({ first, last, note }) => {
      if (!first || !last || last < first) stop("days");
      off = [...off, { id: uuid(), first, last, note }].sort((a, b) => a.first.localeCompare(b.first));
      log("off", `${first} ${last}`);
      return { booked: bookings.filter((b) => b.day >= first && b.day <= last && b.status !== "cancelled").length };
    },
    "POST people": ({ email }) => {
      if (!/^\S+@\S+\.\S+$/.test(email)) stop("email");
      people.push({ email, role: "manager" });
      log("person-add", email);
    },
    "DELETE people": ({ email }) => {
      people.splice(people.findIndex((p) => p.email === email), 1);
      log("person-remove", email);
    },
    "POST bookings": (d) => {
      if (!d.first.trim()) stop("first");
      if (!d.last.trim()) stop("last");
      if (!/^0\d{8,9}$/.test(d.phone.replace(/[\s-]/g, ""))) stop("phone");
      if (d.email ? !/^\S+@\S+\.\S+$/.test(d.email) : d.paid < form.price * 100) stop("email");
      if (!d.consent) stop("consent");
      if (!(d.paid >= 0 && d.paid <= form.price * 100)) stop("amount");
      if (!free(d.day).includes(d.time)) stop("taken");
      const b = person(d.first, "confirmed", null, null, { id: d.attempt, last: d.last, phone: d.phone, email: d.email, lang: d.lang, day: d.day, time: d.time, by_hand: 1, total: form.price * 100, created_at: new Date().toISOString(), payments: d.paid ? [pay(d.paid, "transfer")] : [] });
      bookings.push(b);
      log("add", `${d.day} ${d.time}`, b);
      return { id: b.id };
    },
  };
  const one = {
    "GET copy": (b) => (log("copy", null, b), new Blob([`ตัวอย่างไฟล์ข้อมูล / Sample\r\n${b.first} ${b.last}\r\n${b.phone}\r\n${b.email}`], { type: "text/plain" })),
    "GET message": (b) => (log("message", null, b), { message: b.message }),
    "POST ": (b, { status }) => (Object.assign(b, { status }), log(status === "cancelled" ? "cancel" : "confirm", null, b)),
    "POST time": (b, { day: d, time }) => {
      if (!free(d, b.id).includes(time)) stop("taken");
      Object.assign(b, { day: d, time, status: "confirmed" });
      log("move", `${d} ${time}`, b);
    },
    "POST paid": (b, { amount }) => {
      if (!(amount >= 100 && amount <= b.total - sum(b.payments))) stop("amount");
      b.payments.push(pay(amount, "transfer"));
      if (b.status === "started") Object.assign(b, { status: free(b.wants.day, b.id).includes(b.wants.time) ? "confirmed" : "paid", held: false, by_hand: 1 });
      if (b.wants && b.status === "confirmed") Object.assign(b, b.wants, { wants: undefined });
      log("paid", String(amount), b);
    },
    "POST refund": (b, { amount, cancel }) => {
      if (!(amount >= 100 && amount <= shown(b).left)) stop("amount");
      const { method } = b.payments.at(-1);
      b.refunds.push({ amount, state: method === "transfer" ? "succeeded" : method === "promptpay" ? "requires_action" : "pending", answer_by: day(45) });
      log("refund", String(amount), b);
      if (cancel) b.status = "cancelled";
    },
    "DELETE ": (b) => {
      if (b.refunds.some((r) => ["requires_action", "pending"].includes(r.state))) stop("refunding");
      bookings.splice(bookings.indexOf(b), 1);
      for (const a of activity) if (a.booking === b.id) a.first = a.last = null;
      log("erase", null, { id: b.id });
    },
  };
  globalThis.demoCall = async (method, path, data) => {
    const [plain, query] = path.split("?");
    if (query && method === "GET") data = Object.fromEntries(new URLSearchParams(query));
    const [what, id, part = ""] = plain.split("/");
    let answer;
    if (what === "bookings" && id) answer = one[`${method} ${part}`](bookings.find((b) => b.id === id), data);
    else if (what === "site" && id === "pictures") answer = picture(part, data);
    else if (what === "site" && id === "reviews") answer = aboutReview(method, part, data);
    else if (what === "sessions") {
      log("out-device", sessions.find((s) => s.id === id).name);
      sessions = sessions.filter((s) => s.id !== id);
    } else if (what === "calendar" && method === "DELETE") {
      off = off.filter((o) => o.id !== part);
      log("off-end");
    } else answer = answers[`${method} ${plain}`](data);
    return structuredClone(answer ?? { ok: true, calendar: true });
  };

  // Where signing out leads. The real one goes to Cloudflare's own sign-in page.
  globalThis.demoDoor = () => {
    const { el, t } = desk;
    if (desk.$("sheet").open) desk.$("sheet").close();
    const back = el("button", { type: "button", className: "btn", textContent: t("เข้าอีกครั้ง (ตัวอย่าง)", "Come back in (preview)") });
    back.onclick = () => location.reload();
    document.body.replaceChildren(el("main", { className: "door" }, el("h1", { textContent: t("ออกจากระบบแล้ว", "You are signed out") }), el("p", { textContent: t("ของจริงจะขึ้นหน้าเข้าสู่ระบบของ Cloudflare: ใส่อีเมล รับรหัสหนึ่งครั้ง แล้วยืนยันด้วยใบหน้า ลายนิ้วมือ หรือแอป", "The real one shows Cloudflare's sign-in page: your email, a code that works once, then your face, fingerprint or an app.") }), back));
  };
  addEventListener("DOMContentLoaded", () => document.body.append(Object.assign(document.createElement("span"), { className: "sample", textContent: "ตัวอย่าง Sample" })));
  globalThis.demoReceipt = (b, i) => `../bill-sample${b.payments[0].amount === b.total ? "" : i ? "-balance" : "-deposit"}.html`;
}
