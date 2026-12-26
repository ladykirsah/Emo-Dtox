// Shared by every page of the back office: language, menu, talking to the server, dialogs and signing out.
globalThis.desk = (() => {
  const $ = (id) => document.getElementById(id);
  const demo = !!globalThis.demoCall;
  const remember = { get: (k) => { try { return localStorage.getItem(k); } catch {} }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  let lang = remember.get("deskLang") === "en" ? "en" : "th";
  const t = (th, en) => (lang === "en" ? en : th);
  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids.flat().filter((k) => k || k === 0));
    return node;
  };

  // The session is over. The server sends the page on to a new sign-in.
  const over = () => {
    document.body.hidden = true; // nobody should read the page while it leaves
    location.assign("/admin/");
  };
  const call =
    globalThis.demoCall ??
    (async (method, path, data) => {
      const reply = await fetch("/admin/api/" + path, { method, redirect: "manual", headers: data && !(data instanceof Blob) ? { "Content-Type": "application/json" } : {}, body: data instanceof Blob ? data : data && JSON.stringify(data) }).catch(() => {
        throw new Error("offline");
      });
      // Cloudflare answers with a redirect once its own sign-in has run out.
      if (reply.type === "opaqueredirect" || reply.status === 401) {
        over();
        throw new Error("ended");
      }
      if (reply.ok && reply.headers.has("Content-Disposition")) return reply.blob();
      const answer = await reply.json().catch(() => ({}));
      if (!reply.ok) throw new Error(answer.error || "server");
      return answer;
    });

  const reasons = {
    offline: ["เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่", "No connection. Check your internet and try again."],
    "sign-in": ["ต้องเข้าสู่ระบบก่อน โหลดหน้านี้ใหม่", "Please sign in first. Reload this page."],
    "not-invited": ["อีเมลนี้ไม่มีสิทธิ์เข้าหลังบ้านแล้ว", "This email no longer has access."],
    "owner-only": ["เรื่องนี้ทำได้เฉพาะโค้ช", "Only the coach can do this."],
    taken: ["เวลานี้มีคนจองแล้วหรือปิดอยู่ เลือกเวลาอื่น", "This time is booked or closed. Choose another."],
    calendar: ["ตอนนี้อ่าน Google Calendar ไม่ได้ อีกสักครู่ลองใหม่", "Google Calendar cannot be read right now. Try again in a moment."],
    changed: ["การจองนี้เพิ่งเปลี่ยนไป โหลดหน้านี้ใหม่แล้วดูอีกครั้ง", "This booking has just changed. Reload the page and look again."],
    status: ["การจองนี้เพิ่งเปลี่ยนไป โหลดหน้านี้ใหม่แล้วดูอีกครั้ง", "This booking has just changed. Reload the page and look again."],
    "just-paid": ["ลูกค้าคนนี้เพิ่งชำระเงินหรือกำลังชำระ โหลดหน้านี้ใหม่แล้วดูอีกครั้ง", "This client has just paid, or is paying now. Reload the page and look again."],
    refunding: ["ยังคืนเงินไม่เสร็จ รอให้เสร็จก่อนแล้วจึงลบ", "A refund is still on its way. Erase after it is done."],
    amount: ["จำนวนเงินไม่ถูกต้อง หรือเกินยอดที่ทำได้", "The amount is not valid, or is more than is possible."],
    balance: ["ยอดเงินพร้อมใช้ใน Stripe ยังไม่พอคืน รอเงินเข้าหรือเติมเงินใน Stripe แล้วลองใหม่", "There is not enough money ready in Stripe. Wait for payments to arrive or top up in Stripe, then try again."],
    part: ["คืนได้แค่บางส่วน โหลดหน้านี้ใหม่ ดูยอดที่คืนแล้ว แล้วลองคืนส่วนที่เหลืออีกครั้ง", "Only part was refunded. Reload the page, check what was returned, then refund the rest."],
    stripe: ["Stripe ไม่รับคำขอนี้ ดูรายละเอียดใน Stripe แล้วลองใหม่", "Stripe did not accept this. Check the details in Stripe, then try again."],
    first: ["ใส่ชื่อ", "Enter the first name."],
    last: ["ใส่นามสกุล", "Enter the last name."],
    phone: ["ใส่เบอร์โทรไทยให้ครบ เช่น 081 234 5678", "Enter a full Thai phone number, such as 081 234 5678."],
    email: ["ใส่อีเมลให้ถูกต้อง", "Enter a valid email."],
    consent: ["ต้องให้ลูกค้ารับทราบนโยบายความเป็นส่วนตัวก่อน", "The client needs to know about the privacy policy first."],
    times: ["ต้องมีเวลาเริ่มอย่างน้อยหนึ่งเวลา", "Keep at least one start time."],
    "too-close": ["เวลาเริ่มใกล้กันเกินไป แต่ละเซสชันใช้ 3 ชั่วโมง และพักอีก 30 นาที", "The start times are too close. Each session takes 3 hours, with 30 minutes between."],
    days: ["ตรวจวันเริ่มและวันสุดท้ายอีกครั้ง", "Check the first and last day."],
    note: ["บันทึกยาวเกิน 200 ตัวอักษร", "The note is longer than 200 characters."],
    month: ["ตรวจเดือนแรกและเดือนสุดท้ายอีกครั้ง", "Check the first and last month."],
    "price-number": ["ใส่ราคาเป็นจำนวนเต็มบาท ตั้งแต่ 100", "Enter the price in whole baht, 100 or more."],
    "deposit-number": ["มัดจำต้องเป็นจำนวนเต็มบาท และน้อยกว่าราคาเต็ม", "The deposit has to be in whole baht and less than the full price."],
    "contact-phone": ["ตรวจเบอร์โทรที่ช่องทางติดต่ออีกครั้ง", "Check the phone number under Contacts."],
    "contact-email": ["ตรวจอีเมลที่ช่องทางติดต่ออีกครั้ง", "Check the email under Contacts."],
    "contact-line": ["ใส่ LINE ID ให้ถูกต้อง เช่น @gentleaura ลูกค้าต้องใช้ทักมาเรื่องเวลา", "Enter a LINE ID, such as @gentleaura. Clients need it to ask about times."],
    "contact-facebook": ["ใส่ลิงก์หน้า Facebook เช่น facebook.com/ชื่อเพจ", "Enter the address of the Facebook page, such as facebook.com/yourpage."],
    "contact-instagram": ["ใส่ลิงก์ Instagram เช่น instagram.com/ชื่อบัญชี", "Enter the Instagram address, such as instagram.com/youraccount."],
    "contact-address": ["ใส่ที่อยู่ทั้งภาษาไทยและอังกฤษ", "Enter the address in both Thai and English."],
    faq: ["ทุกคำถามต้องมีคำถามและคำตอบทั้งภาษาไทยและอังกฤษ และต้องเหลืออย่างน้อยหนึ่งข้อ", "Every question needs its text and answer in Thai and English, and at least one has to stay."],
    certificates: ["ใบรับรองที่มีรูปต้องมีชื่อ ผู้ออกใบ และปี", "A certificate with a picture needs its title, who gave it, and the year."],
    newer: ["มีคนเพิ่งแก้เว็บก่อนหน้านี้ ทิ้งการแก้ไขนี้แล้วเริ่มจากเวอร์ชันล่าสุด", "Someone else has just changed the site. Discard this draft and start from the newest version."],
    permission: ["บันทึกก่อนว่าลูกค้าอนุญาตวันไหนและทางไหน", "First save when and how the client agreed."],
    "picture-type": ["ไฟล์นี้เปิดเป็นรูปไม่ได้ ใช้ JPG, PNG หรือ WebP", "This file does not open as a picture. Use a JPG, PNG or WebP."],
    "picture-size": ["รูปใหญ่เกินไป ลองใช้ภาพหน้าจอ", "The picture is too large. Try a screenshot."],
    "mail-off": ["ยังส่งอีเมลไม่ได้ เพราะยังไม่ได้ตั้งค่าการส่ง", "Emails cannot be sent yet, because sending is not set up."],
    always: ["คนนี้เป็นเจ้าของ เปลี่ยนที่นี่ไม่ได้", "This person is an owner and cannot be changed here."],
  };
  const why = ({ message }) => t(...(reasons[message] ?? ["ทำไม่สำเร็จ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง", "That did not work. Reload the page and try again."]));

  // Short news at the bottom of the screen.
  let quiet;
  const tell = (text) => {
    $("toast").textContent = text;
    $("toast").hidden = false;
    clearTimeout(quiet);
    quiet = setTimeout(() => ($("toast").hidden = true), 7000);
  };

  // One dialog for everything. `go` does the work; trouble is shown inside and the dialog stays open.
  function sheet({ title, body = [], go, act, danger, close = t("ปิด", "Close") }) {
    const box = $("sheet");
    const err = el("p", { className: "err", role: "alert" });
    const button = go && el("button", { className: "btn small" + (danger ? " danger" : ""), type: "submit", textContent: act });
    const form = el("form", { noValidate: true }, el("h2", { id: "sheetTitle", textContent: title }), body, err, el("div", { className: "go" }, el("button", { className: "quiet", type: "button", textContent: close, onclick: () => box.close() }), button));
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (!go) return box.close();
      err.textContent = "";
      button.disabled = true;
      try {
        const next = await go();
        if (form.isConnected && next !== "stay") box.close();
      } catch (error) {
        err.textContent = why(error);
      }
      button.disabled = false;
    };
    box.replaceChildren(form);
    if (!box.open) box.showModal();
    return form;
  }
  let count = 0;
  const field = (label, input, hint) => {
    input.id ||= "f" + ++count;
    const note = hint && el("small", { id: input.id + "h", textContent: hint });
    if (note) input.setAttribute("aria-describedby", note.id);
    return el("div", { className: "field" }, el("label", { htmlFor: input.id, textContent: label }), input, note);
  };
  const tick = (label, input) => {
    input.id ||= "f" + ++count;
    return el("div", { className: "check" }, input, el("label", { htmlFor: input.id, textContent: label }));
  };

  // ---- Menu ----
  const links = { today: ["วันนี้", "Today"], calendar: ["ปฏิทิน", "Calendar"], clients: ["ลูกค้า", "Clients"], money: ["การเงิน", "Money"], website: ["เว็บไซต์", "Website"], settings: ["ตั้งค่า", "Settings"] };
  let me;
  function menu(here) {
    menu.here = here ?? menu.here;
    document.documentElement.lang = lang;
    for (const [key, names] of Object.entries(links)) {
      const link = $("to-" + key);
      link.textContent = t(...names);
      key === menu.here ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current");
    }
    const row = $("menu");
    const at = $("to-" + menu.here);
    if (at && row.scrollWidth > row.clientWidth) row.scrollLeft = at.offsetLeft - row.clientWidth / 3;
    $("menu").ariaLabel = t("เมนูหลังบ้าน", "Back office menu");
    $("out").textContent = t("ออกจากระบบ", "Sign out");
    $("language").textContent = t("English", "ไทย");
    $("language").lang = t("en", "th");
    $("who").textContent = me ? `${me.email} (${me.role === "owner" ? t("เจ้าของ", "owner") : t("ผู้จัดการ", "manager")})` : "";
  }
  const changed = [];
  $("language").onclick = () => {
    lang = t("en", "th");
    remember.set("deskLang", lang);
    menu();
    changed.forEach((run) => run());
  };

  // ---- Signing out ----
  async function out(path = "out") {
    const { to } = await call("POST", path);
    document.body.hidden = !demo;
    demo ? globalThis.demoDoor() : location.assign(to);
  }
  $("out").onclick = () => out().catch((error) => tell(why(error)));

  // The server ends a session that nobody uses. The page warns two minutes before, and never keeps itself alive.
  const WARN = 2 * 60e3;
  let timer;
  let used = Date.now();
  let warned = false;
  async function watch() {
    clearTimeout(timer);
    try {
      me = await call("GET", "me");
    } catch (error) {
      if (error.message !== "ended") timer = setTimeout(watch, 30e3);
      return;
    }
    if (me.left <= 0) return over();
    const last = me.longest <= me.left; // the twelve hours are nearly over, which nothing can extend
    if (me.left <= WARN + 1000) warn(last);
    else {
      if (warned) $("sheet").close(); // another tab is in use
      warned = false;
    }
    timer = setTimeout(watch, me.left <= WARN + 1000 ? Math.min(me.left + 500, 20e3) : Math.min(me.left - WARN, 2 ** 31 - 1));
  }
  function warn(last) {
    if (warned) return;
    warned = true;
    sheet({
      title: last ? t("ใกล้ครบ 12 ชั่วโมงแล้ว", "Nearly 12 hours") : t("ยังอยู่ไหมคะ", "Are you still there?"),
      body: [el("p", { textContent: last ? t("อีก 2 นาทีระบบจะให้เข้าใหม่ บันทึกสิ่งที่ทำค้างไว้ก่อน", "In 2 minutes you will need to sign in again. Finish what you are doing first.") : t("อีก 2 นาทีระบบจะออกให้เอง เพื่อปกป้องข้อมูลลูกค้า", "You will be signed out in 2 minutes, to protect your clients.") })],
      act: last ? t("รับทราบ", "OK") : t("อยู่ต่อ", "Stay signed in"),
      close: t("ออกเลย", "Sign out now"),
      go: async () => {
        if (last) return;
        warned = false;
        await call("POST", "still");
        watch();
      },
    });
    $("sheet").querySelector(".go .quiet").onclick = () => out();
  }
  // Reading and typing count as use too, not only what reaches the server.
  for (const kind of ["pointerdown", "keydown"])
    addEventListener(kind, () => {
      if (warned || Date.now() - used < 60e3) return;
      used = Date.now();
      call("POST", "still").then(watch, () => {});
    }, true);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && watch());
  addEventListener("pageshow", ({ persisted }) => persisted && location.reload());

  const ready = watch().then(() => {
    menu();
    return me;
  });
  return { $, el, t, call, why, tell, sheet, field, tick, menu, out, ready, changed, warn, demo, get lang() { return lang; } };
})();
