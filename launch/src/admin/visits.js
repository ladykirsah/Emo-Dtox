// The coach's results page: where people come from, what they see and where they stop.
{
  const $ = (id) => document.getElementById(id);
  const get =
    globalThis.demoResults ??
    (async (days) => {
      const reply = await fetch("/admin/api/visits?days=" + days);
      if (!reply.ok) throw new Error(reply.status);
      return reply.json();
    });
  let lang = localStorage.getItem("deskLang") === "en" ? "en" : "th";
  let days = 30;
  let data;
  const t = (th, en) => (lang === "en" ? en : th);
  const number = (n) => n.toLocaleString("en-US");
  const people = (n) => t(`${number(n)} คน`, n === 1 ? "1 person" : `${number(n)} people`);
  const share = (n, of) => (of ? Math.round((100 * n) / of) + "%" : "0%");
  const date = (day, style = "short") => new Date(day + "T00:00:00Z").toLocaleDateString(t("th-TH", "en-GB"), { timeZone: "UTC", day: "numeric", month: style });
  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids.flat().filter((k) => k || k === 0));
    return node;
  };

  const sources = { search: ["ค้นหาบน Google และที่อื่น", "Search, such as Google"], facebook: ["Facebook", "Facebook"], instagram: ["Instagram", "Instagram"], line: ["LINE", "LINE"], tiktok: ["TikTok", "TikTok"], youtube: ["YouTube", "YouTube"], ai: ["ผู้ช่วย AI เช่น ChatGPT", "AI assistants, such as ChatGPT"], other: ["เว็บอื่น", "Other sites"], direct: ["เปิดลิงก์ตรง หรือไม่ทราบ", "Opened directly, or not known"] };
  const steps = [["เข้าเว็บ", "Opened the site"], ["ดูส่วนลงทะเบียน", "Saw the register section"], ["เลือกเวลาแล้ว", "Chose a time"], ["กรอกข้อมูลแล้ว", "Filled in their details"], ["กดไปจ่ายเงิน", "Pressed the pay button"], ["จองสำเร็จ", "Booked"]];
  const stops = [["ก่อนถึงส่วนลงทะเบียน", "before the register section"], ["ตอนเลือกเวลา", "at choosing a time"], ["ตอนกรอกข้อมูล", "at filling in their details"], ["ตอนเลือกวิธีจ่าย ก่อนกดจ่ายเงิน", "at the payment step, before pressing pay"], ["หลังกดจ่ายเงิน แต่ยังไม่ได้จ่าย", "after pressing pay, without paying"]];
  const sections = { about: ["emotional detox คืออะไร", "What emotional detox is"], release: ["5 อารมณ์", "The 5 emotions"], process: ["กระบวนการ", "How a session works"], who: ["เหมาะกับใคร", "Who it is for"], outcome: ["สิ่งที่ได้", "What people take away"], coach: ["โค้ช", "The coach"], reviews: ["รีวิว", "Reviews"], price: ["ราคาและเซสชัน", "Price and session"], start: ["ลงทะเบียน", "Register"], faq: ["คำถามที่พบบ่อย", "Questions"] };
  const clicks = { register: ["ปุ่มลงทะเบียน", "Register button"], line: ["LINE", "LINE"], phone: ["เบอร์โทร", "Phone number"], email: ["อีเมล", "Email"] };
  const devices = { phone: ["มือถือ", "Phone"], tablet: ["แท็บเล็ต", "Tablet"], computer: ["คอมพิวเตอร์", "Computer"] };
  const langs = { th: ["ภาษาไทย", "Thai"], en: ["ภาษาอังกฤษ", "English"] };
  const named = (names, key) => (names[key] ? t(...names[key]) : key);

  const bars = (rows) => {
    const most = Math.max(1, ...rows.map((r) => r.n));
    return el("ul", { className: "bars" }, rows.map(({ name, n, more }) => {
      const bar = el("i");
      bar.style.setProperty("--n", n / most);
      return el("li", {}, el("span", { textContent: name }), el("span", { className: "bar" }, n > 0 && bar, number(n)), more && el("small", { textContent: more }));
    }));
  };
  const table = (heads, rows) => el("div", { className: "scroll" }, el("table", {}, el("thead", {}, el("tr", {}, heads.map((h) => el("th", { scope: "col", textContent: h })))), el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c) => el("td", { textContent: typeof c === "number" ? number(c) : c })))))));
  const marked = (what) => data.marks.find((m) => m.what === what)?.people ?? 0;

  // Every day of the period, or every week when there are too many days to read.
  function buckets() {
    const size = days > 31 ? 7 : 1;
    const at = (n) => new Date(Date.parse(data.to) - n * 864e5).toISOString().slice(0, 10);
    const out = [];
    for (let end = 0; end < days; end += size) {
      const [from, to] = [at(Math.min(end + size, days) - 1), at(end)];
      out.unshift({ from, to, n: data.daily.filter((d) => d.day >= from && d.day <= to).reduce((sum, d) => sum + d.visits, 0) });
    }
    return out;
  }
  function chart(list) {
    const most = Math.max(...list.map((b) => b.n), 1);
    const step = 10 ** Math.floor(Math.log10(most));
    const top = most <= 4 ? most : Math.ceil(most / (step / 2)) * (step / 2);
    const every = Math.ceil(list.length / 3.5);
    const box = el("div", { className: "columns", role: "img", ariaLabel: t("กราฟจำนวนครั้งที่เข้าชม ตัวเลขทั้งหมดอยู่ในตารางด้านล่าง", "Chart of visits. All the numbers are in the table below.") }, el("b", { textContent: number(top) }), el("b", { textContent: "0" }));
    const span = ({ from, to }) => (from === to ? date(from) : `${date(from)} - ${date(to)}`);
    list.forEach((b, i) => {
      const last = i === list.length - 1;
      const named = last || (i % every === 0 && list.length - 1 - i >= every * 0.7);
      const slot = el("span", {}, b.n > 0 && el("i"), named && el("em", { textContent: date(last ? b.to : b.from) }), el("u", { textContent: `${span(b)}: ${number(b.n)}` }));
      slot.style.setProperty("--n", b.n / top);
      box.append(slot);
    });
    return [box, el("details", {}, el("summary", { textContent: t("ดูเป็นตาราง", "See as a table") }), table([t("วันที่", "Date"), t("ครั้งที่เข้าชม", "Visits")], list.map((b) => [span(b), b.n])))];
  }

  function summary() {
    const [all, start, , , , booked] = data.steps;
    if (!all) return t("ยังไม่มีข้อมูลในช่วงนี้", "Nothing has been counted in this period yet.");
    const [top] = data.sources.filter((s) => s.source !== "direct");
    const lost = data.steps.slice(1, -1).map((n, i) => ({ n: n - data.steps[i + 2], i: i + 1 })).sort((a, b) => b.n - a.n)[0];
    return [
      t(`${days} วันที่ผ่านมา มีคนเข้าเว็บ ${people(all)} จองสำเร็จ ${people(booked)}`, `In the last ${days} days, ${people(all)} opened the site and ${number(booked)} booked.`),
      top && t(`ที่มามากที่สุดคือ ${named(sources, top.source)} ${people(top.people)}`, `The biggest known source was ${named(sources, top.source)}, with ${people(top.people)}.`),
      start < 20
        ? t("คนที่ไปถึงส่วนลงทะเบียนยังน้อยเกินไปที่จะบอกว่าติดตรงไหน", "Too few people have reached the register section to say where they get stuck.")
        : lost.n > 0 && t(`หลังเห็นส่วนลงทะเบียน คนหยุดมากที่สุด${t(...stops[lost.i])} ${people(lost.n)}`, `After seeing the register section, most people stopped ${t(...stops[lost.i])}: ${number(lost.n)}.`),
    ].filter(Boolean).join(" ");
  }

  const change = () => (!data.before ? t("ช่วงก่อนหน้าไม่มีข้อมูล", "No earlier period to compare") : t(`ช่วงก่อนหน้า ${number(data.before)}`, `${number(data.before)} in the period before`));
  const figure = (name, value, small) => el("div", {}, el("dt", { textContent: name }), el("dd", {}, value, small && el("small", { textContent: small })));
  const part = (title, text, ...body) => [el("h2", { textContent: title }), text && el("p", { textContent: text }), ...body.flat()].filter(Boolean);
  const none = () => el("p", { className: "aside", textContent: t("ยังไม่มีข้อมูล", "Nothing yet") });

  // A link that tells this page where it was put.
  function maker() {
    const places = [["facebook", "post", "โพสต์ Facebook", "Facebook post"], ["facebook", "ad", "โฆษณา Facebook", "Facebook ad"], ["instagram", "bio", "หน้าโปรไฟล์ Instagram", "Instagram profile"], ["instagram", "story", "สตอรี่ Instagram", "Instagram story"], ["instagram", "ad", "โฆษณา Instagram", "Instagram ad"], ["line", "message", "ข้อความ LINE OA", "LINE OA message"], ["tiktok", "bio", "หน้าโปรไฟล์ TikTok", "TikTok profile"], ["google", "ad", "โฆษณา Google", "Google ad"]];
    const place = el("select", { id: "place" }, places.map(([, , th, en], i) => el("option", { value: i, textContent: t(th, en) })));
    const name = el("input", { id: "campaign", maxLength: 60, placeholder: t("เช่น new-year", "such as new-year") });
    const out = el("output", { htmlFor: "place campaign" });
    const copy = el("button", { type: "button", className: "btn small", textContent: t("คัดลอกลิงก์", "Copy the link") });
    const draw = () => {
      const campaign = name.value.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ._-]/gu, "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
      const [source, medium] = places[place.value];
      const link = new URL(data.url);
      link.searchParams.set("utm_source", source);
      link.searchParams.set("utm_medium", medium);
      if (campaign) link.searchParams.set("utm_campaign", campaign);
      out.textContent = campaign ? link.href : t("ตั้งชื่อก่อน แล้วลิงก์จะขึ้นตรงนี้", "Give it a name and the link appears here");
      copy.disabled = !campaign;
    };
    place.onchange = name.oninput = draw;
    copy.onclick = async () => {
      await navigator.clipboard.writeText(out.textContent).then(() => (copy.textContent = t("คัดลอกแล้ว", "Copied")), () => getSelection().selectAllChildren(out));
      setTimeout(() => (copy.textContent = t("คัดลอกลิงก์", "Copy the link")), 2000);
    };
    draw();
    return el("div", { className: "maker" }, el("label", {}, t("จะเอาลิงก์ไปวางที่ไหน", "Where will you put the link?"), place), el("label", {}, t("ชื่อที่คุณจำได้", "A name you will recognise"), name), out, el("div", {}, copy));
  }

  function file() {
    const cell = (v) => `"${String(v).replaceAll('"', '""')}"`;
    const rows = [
      ["section", "item", "people", "booked"],
      ...data.steps.map((n, i) => ["step", steps[i][1], n, ""]),
      ...data.sources.map((s) => ["source", s.source, s.people, s.booked]),
      ...data.sites.map((s) => ["site", s.site, s.people, ""]),
      ...data.campaigns.map((c) => ["campaign", `${c.campaign} (${c.source})`, c.people, c.booked]),
      ...data.marks.map((m) => ["seen or pressed", m.what, m.people, ""]),
      ...data.devices.map((d) => ["device", d.device, d.people, ""]),
      ...data.daily.map((d) => ["visits on a day", d.day, d.visits, ""]),
    ];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    el("a", { href: url, download: `gentle-aura-${data.from}-${data.to}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function draw() {
    document.documentElement.lang = lang;
    document.title = t("ผู้เข้าชมเว็บ", "Website visitors") + " | Gentle Aura";
    $("title").textContent = $("toVisits").textContent = t("ผู้เข้าชมเว็บ", "Website visitors");
    $("toBookings").textContent = t("การจอง", "Bookings");
    $("language").textContent = t("English", "ไทย");
    $("language").lang = t("en", "th");
    $("periods").ariaLabel = t("ช่วงเวลา", "Period");
    $("periods").replaceChildren(
      ...[7, 30, 90].map((n) => {
        const button = el("button", { type: "button", textContent: t(`${n} วัน`, `${n} days`) });
        button.ariaPressed = String(n === days);
        button.onclick = () => {
          days = n;
          load();
        };
        return button;
      }),
    );
    if (!data) return;
    $("state").textContent = globalThis.demoResults ? t("ตัวเลขตัวอย่าง ไม่ใช่ข้อมูลจริง", "Sample numbers, not real ones") : `${date(data.from, "long")} - ${date(data.to, "long")}`;
    $("state").className = globalThis.demoResults ? "draft" : "";
    const [all] = data.steps;
    const visits = data.daily.reduce((sum, d) => sum + d.visits, 0);
    $("page").replaceChildren(
      el("p", { className: "sum", textContent: summary() }),
      el("p", { className: "aside", textContent: t("นับเฉพาะคนที่กดยินยอมเรื่องคุกกี้ จำนวนจริงจึงมากกว่านี้ คนหนึ่งคนหมายถึงหนึ่งเบราว์เซอร์", "Only people who accepted cookies are counted, so the real numbers are higher. A person here means one browser.") }),
      el(
        "dl",
        { className: "figures" },
        figure(t("คนเข้าเว็บ", "People"), number(all), change()),
        figure(t("ครั้งที่เข้าชม", "Visits"), number(visits)),
        figure(t("การจองที่จ่ายแล้ว", "Paid bookings"), number(data.real.bookings), t("ครบทุกคน จากรายการจอง", "Everyone, from the booking list")),
        figure(t("เงินที่ได้รับ (บาท)", "Money received (THB)"), number(data.real.money / 100), t("ก่อนหักเงินคืนและค่าธรรมเนียม", "Before refunds and fees")),
      ),
      ...part(t("คนไปถึงขั้นไหน", "How far people get"), t("แต่ละแถวคือจำนวนคนที่ไปถึงขั้นนั้น", "Each row is how many people got that far."), bars(data.steps.map((n, i) => ({ name: t(...steps[i]), n, more: i > 0 && data.steps[i - 1] > 0 && t(`${share(n, data.steps[i - 1])} ของขั้นก่อนหน้า หยุดไป ${people(data.steps[i - 1] - n)}`, `${share(n, data.steps[i - 1])} of the step before, ${number(data.steps[i - 1] - n)} stopped`) })))),
      ...part(t("คนมาจากไหน", "Where people come from"), t("นับจากครั้งแรกที่แต่ละคนเข้ามา", "Counted from each person's first visit."), data.sources.length ? bars(data.sources.map((s) => ({ name: named(sources, s.source), n: s.people, more: t(`ดูส่วนลงทะเบียน ${number(s.started)} จองสำเร็จ ${number(s.booked)}`, `${number(s.started)} saw the register section, ${number(s.booked)} booked`) }))) : none(), data.sites.length ? el("details", {}, el("summary", { textContent: t("เว็บอื่นมีเว็บไหนบ้าง", "Which other sites") }), table([t("เว็บ", "Site"), t("คน", "People")], data.sites.map((s) => [s.site, s.people]))) : null).filter(Boolean),
      ...part(t("ลิงก์แคมเปญ", "Campaign links"), t("สร้างลิงก์ไว้ใช้ในโพสต์หรือโฆษณาแต่ละชิ้น แล้วดูที่นี่ว่าชิ้นไหนพาคนมาจอง", "Make a link for each post or ad, then see here which one brings bookings."), maker(), data.campaigns.length ? table([t("แคมเปญ", "Campaign"), t("ที่มา", "Source"), t("คน", "People"), t("จองสำเร็จ", "Booked")], data.campaigns.map((c) => [c.campaign, named(sources, c.source), c.people, c.booked])) : el("p", { className: "aside", textContent: t("ยังไม่มีคนเข้ามาจากลิงก์แคมเปญ", "Nobody has come from a campaign link yet.") })),
      ...part(t("คนดูส่วนไหน", "What people look at"), t("เรียงตามลำดับในหน้าเว็บ นับเมื่อหยุดดูอย่างน้อยหนึ่งวินาที", "In the order of the page. Counted when someone stays for at least a second."), bars(Object.keys(sections).filter((s) => s !== "reviews" || marked("see:reviews")).map((s) => ({ name: t(...sections[s]), n: marked("see:" + s) })))),
      ...part(t("คนกดอะไร", "What people press"), null, bars(Object.keys(clicks).map((c) => ({ name: t(...clicks[c]), n: marked("click:" + c) })))),
      ...part(t("อุปกรณ์และภาษา", "Devices and language"), null, data.devices.length ? [bars(data.devices.map((d) => ({ name: named(devices, d.device), n: d.people }))), bars(data.langs.map((l) => ({ name: named(langs, l.lang), n: l.people })))] : none()),
      ...part(days > 31 ? t("ครั้งที่เข้าชมในแต่ละสัปดาห์", "Visits each week") : t("ครั้งที่เข้าชมในแต่ละวัน", "Visits each day"), null, chart(buckets())),
      el("p", {}, el("button", { type: "button", className: "quiet", id: "file", textContent: t("ดาวน์โหลดเป็นไฟล์ตาราง (CSV)", "Download as a spreadsheet (CSV)") })),
      el("p", { className: "aside", textContent: t(`ข้อมูลเก็บไว้ ${data.keepDays} วันแล้วลบเอง ไม่มีชื่อ ไม่มีสิ่งที่ลูกค้าพิมพ์ และไม่รู้ว่าใครแตะอารมณ์ไหน`, `Kept for ${data.keepDays} days, then erased. It holds no names, nothing that people type, and not which emotions anyone tapped.`) }),
    );
    $("file").onclick = file;
  }
  async function load() {
    draw();
    try {
      const wanted = days;
      const answer = await get(wanted);
      if (wanted !== days) return;
      data = answer;
      draw();
    } catch {
      $("state").textContent = t("โหลดไม่ได้ เปิดหน้านี้ใหม่อีกครั้ง", "This did not load. Open the page again.");
    }
  }
  $("language").onclick = () => {
    lang = t("en", "th");
    localStorage.setItem("deskLang", lang);
    draw();
  };
  load();
}
