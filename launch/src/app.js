{
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (id) => document.getElementById(id);
  const say = (th, en) => (document.documentElement.lang === "en" ? en : th);
  let step = 0;

  const emotions = new Emotions($("release"), { say, still });
  $("release").addEventListener("design", (e) => emotions.show(e.detail));
  emotions.draw();

  // On phones and tablets the menu opens over the page, and closes when a link has been chosen.
  $("menu").addEventListener("click", (e) => {
    if (e.target.closest("a") && $("menu").matches(":popover-open")) $("menu").hidePopover();
  });

  // Pictures and headings arrive once, when they scroll into view.
  const arrive = new IntersectionObserver(
    (seen) => {
      document.documentElement.dataset.moving = ""; // the head shows everything if this never happens
      for (const { target, isIntersecting } of seen) {
        if (!isIntersecting) continue;
        target.classList.add("in");
        arrive.unobserve(target);
      }
    },
    { rootMargin: "0px 0px -8%" },
  );
  for (const el of document.querySelectorAll(".slot, h1, h2, #flow, #note, .process ol, .outcome, .reviews ul, .contact")) arrive.observe(el);

  // Short silent films play over their picture. Visitors who want less motion or less data keep the picture.
  const plays = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      if (target.dataset.stopped) continue;
      isIntersecting ? target.play().catch(() => {}) : target.pause();
    }
  });
  if (!still.matches && !navigator.connection?.saveData) {
    for (const slot of document.querySelectorAll("[data-video]")) {
      const film = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, src: slot.dataset.video });
      film.setAttribute("aria-hidden", "true");
      const button = Object.assign(document.createElement("button"), { type: "button", className: "stop", ariaLabel: say("หยุดภาพเคลื่อนไหว", "Pause the moving picture") });
      button.onclick = () => {
        const stop = !film.paused;
        stop ? film.pause() : film.play();
        stop ? (film.dataset.stopped = 1) : delete film.dataset.stopped;
        button.classList.toggle("off", stop);
        button.ariaLabel = stop ? say("เล่นภาพเคลื่อนไหว", "Play the moving picture") : say("หยุดภาพเคลื่อนไหว", "Pause the moving picture");
      };
      film.oncanplay = () => slot.classList.add("filmed");
      slot.append(film, button);
      plays.observe(film);
    }
  }

  // Client messages and certificates open large, one at a time. On a phone, a tap on the picture zooms in.
  const reader = $("reader");
  const picture = $("readerImage");
  let next;
  function read(group, i) {
    const small = group[i].querySelector("img");
    if (!small) return;
    const sizes = small.srcset.split(",");
    picture.src = sizes.at(-1).trim().split(" ")[0] || small.src;
    picture.alt = small.alt;
    $("readerText").textContent = [...group[i].querySelectorAll("span,small")].map((e) => e.textContent).join(", ");
    reader.classList.toggle("wide", group[i].matches(".certificate"));
    reader.classList.remove("near");
    $("readerNext").hidden = group.length < 2;
    next = () => read(group, (i + 1) % group.length);
    if (!reader.open) reader.showModal();
    reader.scrollTop = 0;
  }
  for (const kind of [".chat", ".certificate"]) {
    const group = [...document.querySelectorAll(kind)];
    group.forEach((button, i) => (button.onclick = () => read(group, i)));
  }
  picture.onclick = () => reader.classList.toggle("near");
  $("readerNext").onclick = () => next();
  $("readerClose").onclick = () => reader.close();
  reader.onclick = (e) => {
    if (e.target === reader) reader.close();
  };

  // The row of certificates slides. Its arrows show only when there is more than fits.
  const row = document.querySelector(".wall ul");
  if (row) {
    const arrows = document.querySelector(".arrows");
    const [back, on] = arrows.children;
    const look = () => {
      const more = row.scrollWidth - row.clientWidth;
      arrows.hidden = more < 4;
      back.disabled = row.scrollLeft < 4;
      on.disabled = row.scrollLeft > more - 4;
    };
    back.onclick = () => row.scrollBy({ left: -row.clientWidth * 0.8 });
    on.onclick = () => row.scrollBy({ left: row.clientWidth * 0.8 });
    row.addEventListener("scroll", look, { passive: true });
    new ResizeObserver(look).observe(row);
  }

  // Time, details, payment, done. The step is kept in this tab, because phones often reload
  // the page after a trip to the banking app.
  const picked = {};
  let ticket = JSON.parse(sessionStorage.getItem("booking") ?? "null");
  let days;
  const keep = (more) => sessionStorage.setItem("booking", JSON.stringify((ticket = { ...ticket, ...more })));
  const forget = () => {
    ticket = null;
    sessionStorage.removeItem("booking");
  };
  // Heard by visits.js, which keeps it only for people who agreed to be counted.
  const mark = (what) => document.dispatchEvent(new CustomEvent("mark", { detail: what }));
  const panes = ["f3", "f1", "f2", "f4"].map($);

  const troubles = {
    offline: ["เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง", "No connection. Check your internet and press again."],
    "slow-down": ["ส่งถี่เกินไป รอหนึ่งนาทีแล้วกดอีกครั้ง", "Too many tries. Wait a minute and press again."],
    taken: ["เวลานี้เพิ่งมีคนจองไป เลือกเวลาอื่นได้เลย", "Someone has just taken that time. Please choose another."],
    lost: [
      "เราได้รับเงินของคุณแล้ว แต่เงินเข้าหลังหมดเวลาที่กันไว้ และเวลานั้นมีคนจองไปแล้ว เลือกเวลาใหม่ได้เลย ไม่ต้องจ่ายเพิ่ม",
      "We have your payment, but it arrived after your held time ran out and someone else took it. Please choose another time. There is nothing more to pay.",
    ],
    lostSlip: [
      "เราได้รับสลิปของคุณแล้ว แต่เวลาที่เลือกไว้มีคนจองไปแล้ว เลือกเวลาใหม่ได้เลย ไม่ต้องจ่ายเพิ่ม",
      "We have your slip, but someone else took your time. Please choose another. There is nothing more to pay.",
    ],
    "no-deposit": ["นัดนี้ใกล้เกินกว่าจะจ่ายมัดจำก่อน เลือกจ่ายเต็มจำนวน หรือเปลี่ยนเวลา", "This session is too soon for a deposit. Pay in full, or change the time."],
    changed: ["การจองนี้เพิ่งมีการเปลี่ยนแปลง กดอีกครั้ง", "This booking has just changed. Please press again."],
    calendar: ["ตอนนี้ดูเวลาว่างไม่ได้ อีกสักครู่กดอีกครั้ง", "We cannot see the free times right now. Press again in a moment."],
    "slip-type": ["ไฟล์นี้เปิดไม่ได้ ใช้รูป JPG, PNG, WebP หรือ HEIC", "We cannot open that file. Use a JPG, PNG, WebP or HEIC picture."],
    "slip-size": ["รูปใหญ่เกิน 8 MB ลองส่งเป็นภาพหน้าจอ", "That picture is over 8 MB. Try a screenshot instead."],
    unpaid: ["ยังไม่มีการชำระเงิน เรายังกันเวลาไว้ให้ กดชำระเงินเมื่อพร้อม", "Nothing has been paid yet. Your time is still held. Press the button when you are ready."],
    waiting: ["ธนาคารกำลังยืนยันการชำระเงิน ไม่ต้องจ่ายซ้ำ อีกสักครู่กดปุ่มนี้อีกครั้ง", "Your bank is still confirming the payment. Do not pay again. Press the button again in a moment."],
    "not-paid": ["ชำระเงินก่อน แล้วจึงเลือกเวลา", "Please pay first, then choose a time."],
    "no-slip": ["ส่งรูปสลิปก่อน แล้วจึงเลือกเวลา", "Send your slip first, then choose a time."],
    "already-booked": ["การจองนี้เสร็จแล้ว หากต้องการแก้ไข กรุณาติดต่อเรา", "This booking is already complete. Contact us to change it."],
    "not-found": ["ไม่พบการจองนี้แล้ว กรุณาเลือกเวลาและกรอกข้อมูลใหม่", "We can no longer find this booking. Please choose a time and fill in your details again."],
    server: ["ระบบขัดข้อง กดอีกครั้ง หากยังไม่ได้ กรุณาติดต่อเรา", "Something went wrong on our side. Press again, or contact us if it keeps happening."],
  };
  // Runs one step: locks its button, and puts any trouble in words beside it.
  async function run(form, note, work) {
    const button = form.querySelector(".btn");
    $(note).textContent = "";
    button.disabled = true;
    form.ariaBusy = "true";
    try {
      await work();
    } catch (error) {
      if (error.message === "not-found") forget();
      // A time or a booking that is gone can only be mended in the first step.
      if (["taken", "not-found"].includes(error.message) && step) {
        go(0);
        note = "pick-e";
      } else if (error.message === "taken" || error.message === "calendar") await load().catch(() => {});
      $(note).textContent = say(...(troubles[error.message] ?? troubles.server));
    } finally {
      button.disabled = false;
      form.ariaBusy = "false";
    }
  }
  function loosen() {
    const valid = Object.values(rules).filter(([ok], i) => ok($(Object.keys(rules)[i]))).length;
    const chosen = (picked.day !== undefined) + (picked.time !== undefined);
    const at = [0.12 * chosen, 0.36 + 0.056 * valid, 0.7 + 0.14 * ($("slip")?.files.length ? 1 : 0), 1][step];
    $("stepRail").style.setProperty("--at", at);
  }
  function go(to, quietly) {
    step = to;
    if (to) mark([, "step:details", "step:pay", "booked"][to]);
    keep({ step });
    panes.forEach((p, i) => (p.hidden = i !== to));
    [...$("steps").children].forEach((li, i) => {
      li.classList.toggle("done", i < to);
      i === to ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current");
    });
    loosen();
    if (to === 3) {
      drawDone();
      if (!quietly) setTimeout(() => celebrate($("stepRail")), 650);
    }
    $("steps").parentElement.hidden = false;
    for (const id of ["f5", "asked"]) $(id).hidden = true;
    if (to === 0) lookUp();
    if (to === 2) offerPlans();
    if (to === 1 || to === 2) for (const el of document.querySelectorAll(".chosen b")) el.textContent = moment();
    if (quietly) return;
    panes[to].querySelector("h3").focus({ preventScroll: true });
    $("panel").scrollIntoView({ block: "start" });
  }
  for (const b of document.querySelectorAll("[data-back]")) b.onclick = () => go(+b.dataset.back);

  const rules = {
    first: [(el) => el.value.trim(), "กรอกชื่อของคุณ", "Enter your first name"],
    last: [(el) => el.value.trim(), "กรอกนามสกุลของคุณ", "Enter your last name"],
    phone: [(el) => /^(\+66|0)\d{8,9}$/.test(el.value.replace(/[\s-]/g, "")), "กรอกเบอร์ให้ครบ เช่น 081 234 5678", "Enter a full Thai number, such as 081 234 5678"],
    email: [(el) => el.value && el.checkValidity(), "กรอกอีเมลให้ถูกต้อง เช่น name@example.com", "Enter a valid email, such as name@example.com"],
    consent: [(el) => el.checked, "กดยินยอมก่อน เพื่อให้เราติดต่อคุณได้", "Tick the box so we can contact you"],
  };
  const touched = new Set();
  function check(id) {
    const [ok, th, en] = rules[id];
    const good = !!ok($(id));
    touched.add(id);
    $(id).setAttribute("aria-invalid", !good);
    $(id + "-e").textContent = good ? "" : say(th, en);
    return good;
  }
  for (const id in rules) {
    $(id).addEventListener("input", () => {
      if (touched.has(id)) check(id);
      $(id).parentElement.classList.toggle("ok", !!rules[id][0]($(id)));
      loosen();
    });
  }
  if ($("slip"))
    $("slip").onchange = () => {
      $("f2-e").textContent = "";
      loosen();
    };

  $("f1").onsubmit = (e) => {
    e.preventDefault();
    const bad = Object.keys(rules).filter((id) => !check(id));
    if (bad.length) return $(bad[0]).focus();
    run(e.target, "f1-e", async () => {
      const details = { lang: say("th", "en"), consent: true, website: $("website").value };
      for (const id of ["first", "last", "phone", "email", "message"]) details[id] = $(id).value;
      Object.assign(details, { day: ticket.day, time: ticket.time });
      if (ticket.id) await api.update(ticket, details);
      else keep(await api.register(details));
      keep({ name: `${details.first.trim()} ${details.last.trim()}`, email: details.email.trim() });
      go(2);
    });
  };
  $("f2").onsubmit = (e) => {
    e.preventDefault();
    if (!$("slip") || $("slip").files.length) mark("step:paypage");
    if (!$("slip")) return run(e.target, "f2-e", async () => settle(await api.pay(ticket, plan())));
    const [file] = $("slip").files;
    if (!file) {
      $("f2-e").textContent = say("แนบรูปสลิปโอนเงินก่อน", "Add your payment slip first");
      return $("slip").focus();
    }
    run(e.target, "f2-e", async () => {
      if (file.size > 8 * 1024 * 1024) throw new Error("slip-size");
      const { day, time } = await api.slip(ticket, file);
      keep({ slip: true, day, time });
      finish();
    });
  };

  // Stripe's own page takes the payment, then sends the client back here.
  function settle({ state, url, receipt, paid, owed, due, day, time }) {
    if (state === "paid") {
      keep({ paid: true, receipt, sum: paid, owed, due, day, time });
      finish();
    } else if (url) location.assign(url);
    else throw new Error(state === "waiting" ? "waiting" : "unpaid");
  }

  // The whole price, or a deposit while there is still time to pay the rest. The server checks this again.
  const baht = (satang) => (satang / 100).toLocaleString("en-US") + say(" บาท", " THB");
  const clock = (ms) => {
    const at = new Date(ms + 7 * 3600e3).toISOString();
    return dayName(at.slice(0, 10), "long") + say(" เวลา ", " at ") + at.slice(11, 16);
  };
  const plan = () => document.querySelector("[name=plan]:checked")?.value;
  function offerPlans() {
    if (!$("plan")) return;
    const { deposit, hours, price } = $("plan").dataset;
    const due = Date.parse(`${ticket.day}T${ticket.time}:00+07:00`) - hours * 3600e3;
    const offered = deposit && due > Date.now();
    $("planDeposit").hidden = !offered;
    if (offered) $("planRest").textContent = say(`อีก ${baht(price - deposit)} จ่ายภายใน${clock(due)}`, `Then ${baht(price - deposit)} by ${clock(due)}`);
    document.querySelector(`[name=plan][value=${offered && ticket.plan === "deposit" ? "deposit" : "full"}]`).checked = true;
  }
  $("plan")?.addEventListener("change", () => keep({ plan: plan() }));

  // The money can arrive after the held time has gone to someone else. Then only the time is chosen again.
  const finish = () => go(ticket.day ? 3 : 0);

  const dayName = (day, style) => new Date(day + "T00:00:00Z").toLocaleDateString(say("th-TH", "en-GB"), { timeZone: "UTC", weekday: style, day: "numeric", month: style });
  const moment = () => dayName(ticket.day, "long") + say(" เวลา ", " at ") + ticket.time;
  async function load() {
    ({ days } = await api.times(ticket?.id && ticket).catch((error) => {
      if (error.message !== "not-found") throw error;
      forget();
      return api.times();
    }));
    $("pickGo").textContent = ticket?.paid || ticket?.slip ? say("จองเวลานี้", "Book this time") : say("ไปกรอกข้อมูล", "Continue to your details");
    if (!days.some((d) => d.day === picked.day && d.times.includes(picked.time))) delete picked.time;
    if (!days.some((d) => d.day === picked.day)) delete picked.day;
    $("pickBody").hidden = !days.length;
    if (!days.length)
      $("pick-e").textContent = ticket?.paid || ticket?.slip
        ? say("ตอนนี้ยังไม่มีเวลาว่าง เราได้รับเงินของคุณแล้ว บอกวันที่สะดวกไว้ด้านล่างได้เลย", "There are no free times right now. We have your payment. Tell us below when suits you.")
        : say("ตอนนี้ยังไม่มีเวลาว่าง บอกวันที่สะดวกไว้ด้านล่างได้เลย", "There are no free times right now. Tell us below when suits you.");
    else if (ticket?.paid || ticket?.slip) $("pick-e").textContent = say(...troubles[ticket.paid ? "lost" : "lostSlip"]);
    drawPicks();
    loosen();
  }
  const lookUp = () => load().catch(({ message }) => ($("pick-e").textContent = say(...(troubles[message] ?? troubles.server))));
  // The nearest days are one tap away. Everything after them is in a calendar, one month at a time.
  const NEAR = 8;
  let month; // the month on show, such as 2027-01, or nothing while the nearest days are shown
  const monthOf = (day) => day.slice(0, 7);
  function drawPicks() {
    if (picked.day && days.findIndex((d) => d.day === picked.day) >= NEAR) month ??= monthOf(picked.day);
    if (days.length <= NEAR) month = undefined;
    $("days").parentElement.hidden = !!month;
    $("month").hidden = !month;
    $("days").replaceChildren(...(month ? [] : days.slice(0, NEAR).map(({ day }) => option("day", day, dayName(day, "short")))));
    if (!month && days.length > NEAR) {
      const later = Object.assign(document.createElement("button"), { type: "button", id: "later", textContent: say("ดูวันอื่น", "Later dates") });
      later.onclick = () => {
        month = monthOf(days[NEAR].day);
        drawPicks();
        ($("monthOn").disabled ? $("soon") : $("monthOn")).focus({ preventScroll: true });
      };
      $("days").append(later);
    }
    if (month) drawMonth();
    drawTimes();
  }
  function option(key, value, name) {
    const label = document.createElement("label");
    const input = Object.assign(document.createElement("input"), { type: "radio", name: key, checked: picked[key] === value });
    input.onchange = () => {
      picked[key] = value;
      $("pick-e").textContent = "";
      if (key === "day") {
        if (!days.find((d) => d.day === value).times.includes(picked.time)) delete picked.time;
        drawTimes();
      }
      loosen();
    };
    label.append(input, name);
    return label;
  }
  function drawTimes() {
    const day = days.find((d) => d.day === picked.day);
    $("times").replaceChildren(...(day?.times ?? []).map((t) => option("time", t, t)));
    $("timesBox").hidden = !day;
    if (day) $("timesOf").textContent = dayName(day.day, "long");
  }
  function drawMonth() {
    const start = new Date(month + "-01T00:00:00Z");
    const inMonth = (n) => `${month}-${String(n).padStart(2, "0")}`;
    const lang = say("th-TH", "en-GB");
    $("monthName").textContent = start.toLocaleDateString(lang, { timeZone: "UTC", month: "long", year: "numeric" });
    // Any week will do for the names; this one starts on a Sunday, as the calendar does.
    $("weekdays").replaceChildren(...Array.from({ length: 7 }, (_, n) => Object.assign(document.createElement("span"), { textContent: new Date(Date.UTC(2027, 0, 3 + n)).toLocaleDateString(lang, { timeZone: "UTC", weekday: "short" }) })));
    const free = new Set(days.map((d) => d.day));
    const cells = Array.from({ length: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate() }, (_, n) => {
      const day = inMonth(n + 1);
      if (!free.has(day)) return Object.assign(document.createElement("span"), { textContent: n + 1 });
      const cell = option("day", day, n + 1);
      cell.firstChild.ariaLabel = dayName(day, "long");
      return cell;
    });
    cells[0].style.gridColumnStart = start.getUTCDay() + 1;
    $("dates").replaceChildren(...cells);
    const last = days.at(-1).day;
    $("monthBack").disabled = month <= monthOf(days[0].day);
    $("monthOn").disabled = month >= monthOf(last);
    const until = dayName(last, "long");
    $("monthNote").textContent = days.some((d) => monthOf(d.day) === month)
      ? say(`วันที่มีกรอบคือวันที่ว่าง จองล่วงหน้าได้ถึง${until}`, `Days with an outline are free. You can book up to ${until}.`)
      : say("เดือนนี้ไม่มีวันว่างแล้ว ลองดูเดือนอื่น หรือขอวันอื่นด้านล่าง", "No free days left this month. Try another month, or ask for another time below.");
  }
  for (const [id, by] of [["monthBack", -1], ["monthOn", 1]])
    $(id).onclick = () => {
      const to = new Date(month + "-01T00:00:00Z");
      to.setUTCMonth(to.getUTCMonth() + by);
      month = to.toISOString().slice(0, 7);
      drawMonth();
      if ($(id).disabled) $(by > 0 ? "monthBack" : "monthOn").focus({ preventScroll: true });
    };
  $("soon").onclick = () => {
    month = undefined;
    // A later day would open the calendar again, so it is let go.
    if (days.findIndex((d) => d.day === picked.day) >= NEAR) for (const key of ["day", "time"]) delete picked[key];
    drawPicks();
    loosen();
    ($("later") ?? $("other")).focus({ preventScroll: true });
  };

  // None of the free times suit them, so they say what would. Nothing is booked or paid.
  const paidAlready = () => ticket?.paid || ticket?.slip;
  function showAsk(id) {
    for (const pane of [...panes, $("f5"), $("asked")]) pane.hidden = pane.id !== id;
    $("steps").parentElement.hidden = true;
    $(id).querySelector("h3").focus({ preventScroll: true });
    $("panel").scrollIntoView({ block: "start" });
  }
  $("other").onclick = () => {
    $("askNote").textContent = paidAlready()
      ? say("เราได้รับเงินของคุณแล้ว ไม่ต้องจ่ายเพิ่ม บอกวันที่สะดวก แล้วโค้ชแก้วจะติดต่อกลับ", "We have your payment and there is nothing more to pay. Tell us when suits you and Coach Kaew will contact you.")
      : say("เลือกเท่าที่รู้ก็พอ โค้ชแก้วจะติดต่อกลับเพื่อหาเวลาที่ลงตัว ยังไม่ต้องชำระเงิน", "Fill in what you know. Coach Kaew will contact you to find a time. There is nothing to pay yet.");
    const day = (plus) => new Date(Date.now() + 7 * 3600e3 + plus * 864e5).toISOString().slice(0, 10);
    Object.assign($("askAfter"), { min: day(0), max: day(365) });
    if (!$("askName").value) $("askName").value = ticket?.name ?? "";
    if (!$("askContact").value) $("askContact").value = ticket?.email ?? "";
    showAsk("f5");
  };
  for (const b of document.querySelectorAll("[data-pick]")) b.onclick = () => go(0);
  const chosen = (id) => [...$(id).querySelectorAll(":checked")].map((c) => c.value);
  const askRules = {
    askAfter: [(el) => el.checkValidity(), "เลือกวันนี้หรือวันหลังจากนี้ ภายใน 1 ปี", "Choose today or a later day, within a year"],
    askName: [(el) => el.value.trim(), "กรอกชื่อของคุณ", "Enter your name"],
    askContact: [(el) => el.value.trim().length > 3, "กรอกเบอร์ อีเมล หรือ LINE ID เพื่อให้โค้ชติดต่อกลับได้", "Enter a phone number, email or LINE ID so the coach can reach you"],
    askConsent: rules.consent,
  };
  const askCheck = (id) => {
    const [ok, th, en] = askRules[id];
    const good = !!ok($(id));
    $(id).setAttribute("aria-invalid", !good);
    $(id + "-e").textContent = good ? "" : say(th, en);
    return good;
  };
  for (const id in askRules) $(id).addEventListener("input", () => $(id).ariaInvalid === "true" && askCheck(id));
  $("f5").addEventListener("input", () => ($("askWish-e").textContent = ""));
  $("f5").onsubmit = (e) => {
    e.preventDefault();
    const wish = { days: chosen("askDays").join().split(",").filter(Boolean).map(Number), times: chosen("askTimes"), earliest: $("askAfter").value, note: $("askMore").value };
    const told = wish.days.length || wish.times.length || wish.earliest || wish.note.trim();
    $("askWish-e").textContent = told ? "" : say("บอกวันหรือเวลาที่สะดวกอย่างน้อยหนึ่งอย่าง", "Tell us at least one day or time that suits you");
    const bad = Object.keys(askRules).filter((id) => !askCheck(id));
    if (!told) return $("askDays").querySelector("input").focus();
    if (bad.length) return $(bad[0]).focus();
    run(e.target, "f5-e", async () => {
      await api.ask(paidAlready() ? ticket : null, { ...wish, name: $("askName").value, contact: $("askContact").value, lang: say("th", "en"), consent: true, website: $("website").value });
      $("askedText").textContent = paidAlready()
        ? say("โค้ชแก้วจะติดต่อกลับทางช่องทางที่คุณให้ไว้ เราเก็บการชำระเงินของคุณไว้แล้ว ไม่ต้องจ่ายเพิ่ม", "Coach Kaew will contact you the way you asked. Your payment is safe with us and there is nothing more to pay.")
        : say("โค้ชแก้วจะติดต่อกลับทางช่องทางที่คุณให้ไว้ ตอนนี้ยังไม่มีการจองและยังไม่ต้องชำระเงิน", "Coach Kaew will contact you the way you asked. Nothing is booked yet and there is nothing to pay.");
      $("f5").reset();
      showAsk("asked");
    });
  };
  $("f3").onsubmit = (e) => {
    e.preventDefault();
    if (!days) return run(e.target, "pick-e", load);
    if (!picked.day || !picked.time) {
      $("pick-e").textContent = say("เลือกทั้งวันและเวลาก่อนจอง", "Choose both a day and a time");
      return;
    }
    // Someone who has already paid only needs a new time.
    if (ticket?.paid || ticket?.slip)
      return run(e.target, "pick-e", async () => {
        const { day, time } = await api.book(ticket, picked.day, picked.time);
        keep({ day, time });
        go(3);
      });
    keep(picked);
    go(1);
  };
  function drawDone() {
    $("doneTitle").textContent = moment();
    const { paid, receipt, owed } = ticket;
    $("doneText").textContent = paid
      ? owed
        ? say("ได้รับมัดจำแล้ว นัดของคุณยืนยันแล้ว", "We have your deposit and your session is confirmed.")
        : say("ชำระเงินเรียบร้อย นัดของคุณยืนยันแล้ว", "Your payment is complete and your session is confirmed.")
      : say(
          "เรากันเวลานี้ไว้ให้คุณแล้ว เมื่อตรวจสอบการชำระเงินเสร็จ เราจะยืนยันนัดกับคุณทางเบอร์มือถือหรืออีเมล",
          "This time is held for you. Once your payment is checked, we will confirm by phone or email.",
        );
    $("billNo").textContent = "GA-" + ticket.id.slice(0, 8).toUpperCase();
    $("billName").textContent = ticket.name ?? "";
    $("billState").textContent = paid ? (owed ? say("จ่ายมัดจำแล้ว", "Deposit paid") : say("ชำระแล้ว", "Paid")) : say("รอตรวจสลิป", "Slip being checked");
    $("mail").hidden = !paid;
    $("mailTo").textContent = ticket.email ?? "";
    $("open").hidden = !paid;
    $("receipt").href = receipt ?? billLink();
    for (const id of ["rest", "billPaid", "billOwed"]) $(id).hidden = !owed;
    if (!owed) return;
    $("receipt").textContent = say("เปิดบิลมัดจำ", "Open the deposit bill");
    $("keepBill").textContent = say("คัดลอกลิงก์ของคุณ", "Copy your private link");
    $("keepNote").textContent = say("ลิงก์นี้ใช้เปิดบิลและจ่ายส่วนที่เหลือ เก็บไว้เฉพาะตัว", "Use the link to open your bills and pay the rest. Keep it to yourself.");
    $("restSum").textContent = baht(owed);
    $("restDue").textContent = say("จ่ายภายใน", "Pay by ") + clock(ticket.due);
    $("restPay").href = billLink();
    $("billPaid").lastElementChild.textContent = baht(ticket.sum);
    $("billOwed").lastElementChild.textContent = baht(owed);
  }
  // The key sits after the #, which browsers never send to a server or pass on to another site.
  const billLink = () => new URL($("keepBill").dataset.page + "#" + ticket.id + "." + ticket.bill, location.href).href;
  $("keepBill").onclick = async () => {
    try {
      await navigator.clipboard.writeText(billLink());
      $("keepNote").textContent = say("คัดลอกแล้ว วางเก็บไว้ในที่ที่มีแต่คุณเปิดได้", "Copied. Paste it somewhere only you can open.");
    } catch {
      open(billLink(), "_blank", "noopener"); // copying is not allowed here, so show the page itself
    }
  };

  // Petals that fly up when a booking is finished.
  function celebrate(from) {
    if (still.matches) return;
    const box = from.getBoundingClientRect();
    const layer = document.createElement("div");
    layer.className = "burst";
    layer.style.left = box.left + box.width / 2 + "px";
    layer.style.top = box.top + box.height / 2 + "px";
    document.body.append(layer);
    const colours = ["#b5363f", "#8fa3dc", "#8a68b5", "#ecd699", "#e39aa3", "#d9b36c"];
    const flights = Array.from({ length: 44 }, (_, i) => {
      const bit = document.createElement("i");
      bit.style.background = colours[i % 6];
      bit.style.width = 9 + Math.random() * 11 + "px";
      layer.append(bit);
      const x = (Math.random() - 0.5) * Math.min(box.width * 1.3, innerWidth * 0.95);
      const up = -70 - Math.random() * 190;
      const spin = Math.random() * 540 - 270;
      return bit.animate(
        [
          { transform: "translate(0,0) rotate(0) scale(.2)", opacity: 1 },
          { transform: `translate(${x * 0.8}px,${up}px) rotate(${spin}deg) scale(1)`, opacity: 1, offset: 0.35, easing: "ease-in" },
          { transform: `translate(${x}px,${up + 330}px) rotate(${spin * 2}deg) scale(1)`, opacity: 0 },
        ],
        { duration: 1700 + Math.random() * 900, easing: "cubic-bezier(.1,.8,.3,1)", fill: "both" },
      ).finished;
    });
    Promise.allSettled(flights).then(() => layer.remove());
  }

  // Pick up where this tab left off; otherwise look up the free times when the form comes near.
  if (ticket?.day) Object.assign(picked, { day: ticket.day, time: ticket.time });
  if (ticket?.step) go(ticket.step, true);
  // Back from the payment page. The address says so, but only the server knows whether money arrived.
  const back = new URLSearchParams(location.search).get("pay");
  if (back) {
    history.replaceState(null, "", location.pathname + location.hash);
    if (ticket?.step === 2) run($("f2"), "f2-e", async () => settle(await api.payment(ticket)));
    else if (!ticket) $("pick-e").textContent = say("ถ้าชำระเงินไปแล้ว นัดของคุณบันทึกแล้ว ไม่ต้องจองหรือจ่ายซ้ำ ดูใบเสร็จในอีเมล หรือติดต่อเรา", "If you have already paid, your booking is saved. Do not book or pay again. Check your email for the receipt, or contact us.");
  }
  // The open times load on the way past, and push down whatever a visitor was jumping to below them. So jump again.
  let bound = { to: $(location.hash.slice(1)), at: Date.now() };
  for (const sign of ["wheel", "touchmove", "keydown"]) addEventListener(sign, () => (bound = {}), { passive: true });
  addEventListener("click", ({ target }) => {
    const link = target.closest('a[href^="#"]');
    if (link) bound = { to: $(link.hash.slice(1)), at: Date.now() };
  });
  const arriveAgain = () => {
    if (bound.to && Date.now() - bound.at < 5000 && $("panel").compareDocumentPosition(bound.to) & Node.DOCUMENT_POSITION_FOLLOWING) bound.to.scrollIntoView();
  };
  new IntersectionObserver(
    ([{ isIntersecting }], watch) => {
      if (!isIntersecting) return;
      watch.disconnect();
      if (!days) lookUp().then(arriveAgain);
    },
    { rootMargin: "600px" },
  ).observe($("panel"));
}
