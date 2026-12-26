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

  // Details, payment, date, done. The step is kept in this tab, because phones often reload
  // the page after a trip to the banking app.
  const picked = {};
  let ticket = JSON.parse(store.getItem("booking") ?? "null");
  let days;
  // From the payment until a date is chosen, this browser keeps the booking number after the tab is closed too.
  // It holds no name, phone number or email.
  const keep = (more) => {
    store.setItem("booking", JSON.stringify((ticket = { ...ticket, ...more })));
    const { id, key, bill, paid, slip, offer, plan, day, asked } = ticket;
    if (day) later.removeItem("undated");
    else if (paid || slip || asked) later.setItem("undated", JSON.stringify({ id, key, bill, paid, slip, offer, plan, asked }));
  };
  const forget = () => {
    ticket = null;
    store.removeItem("booking");
    later.removeItem("undated");
  };
  // Heard by visits.js, which keeps it only for people who agreed to be counted.
  const mark = (what) => document.dispatchEvent(new CustomEvent("mark", { detail: what }));
  const panes = ["f1", "f2", "f3", "f4"].map($);

  const troubles = {
    offline: ["เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง", "No connection. Check your internet and press again."],
    "slow-down": ["ส่งถี่เกินไป รอหนึ่งนาทีแล้วกดอีกครั้ง", "Too many tries. Wait a minute and press again."],
    taken: ["เวลานี้เพิ่งมีคนจองไป เลือกเวลาอื่นได้เลย", "Someone has just taken that time. Please choose another."],
    price: ["ราคาบนเว็บเพิ่งเปลี่ยน โหลดหน้านี้ใหม่เพื่อดูราคาล่าสุดก่อนจอง", "The price has just changed. Reload this page to see the new one before you book."],
    "no-deposit": ["ตอนนี้จ่ายมัดจำก่อนไม่ได้ เลือกจ่ายเต็มจำนวน", "A deposit is not possible right now. Please pay in full."],
    changed: ["การจองนี้เพิ่งมีการเปลี่ยนแปลง กดอีกครั้ง", "This booking has just changed. Please press again."],
    calendar: ["ตอนนี้ดูเวลาว่างไม่ได้ อีกสักครู่กดอีกครั้ง", "We cannot see the free times right now. Press again in a moment."],
    "slip-type": ["ไฟล์นี้เปิดไม่ได้ ใช้รูป JPG, PNG, WebP หรือ HEIC", "We cannot open that file. Use a JPG, PNG, WebP or HEIC picture."],
    "slip-size": ["รูปใหญ่เกิน 8 MB ลองส่งเป็นภาพหน้าจอ", "That picture is over 8 MB. Try a screenshot instead."],
    unpaid: ["ยังไม่มีการชำระเงิน กดชำระเงินเมื่อพร้อม", "Nothing has been paid yet. Press the button when you are ready."],
    waiting: ["ธนาคารกำลังยืนยันการชำระเงิน ไม่ต้องจ่ายซ้ำ อีกสักครู่กดปุ่มนี้อีกครั้ง", "Your bank is still confirming the payment. Do not pay again. Press the button again in a moment."],
    "not-paid": ["ชำระเงินก่อน แล้วจึงเลือกเวลา", "Please pay first, then choose a time."],
    "no-slip": ["ส่งรูปสลิปก่อน แล้วจึงเลือกเวลา", "Send your slip first, then choose a time."],
    "already-booked": ["การจองนี้เสร็จแล้ว หากต้องการแก้ไข กรุณาติดต่อเรา", "This booking is already complete. Contact us to change it."],
    "not-found": ["ไม่พบการลงทะเบียนนี้แล้ว กรุณากรอกข้อมูลใหม่ ถ้าชำระเงินไปแล้ว ไม่ต้องจ่ายซ้ำ ติดต่อเราได้เลย", "We can no longer find this registration. Please fill in your details again. If you have already paid, do not pay again. Contact us instead."],
    server: ["ระบบขัดข้อง กดอีกครั้ง หากยังไม่ได้ กรุณาติดต่อเรา", "Something went wrong on our side. Press again, or contact us if it keeps happening."],
  };
  // Runs one step: locks its button, and puts any trouble in words beside it.
  async function run(form, note, work, quietly) {
    const button = form.querySelector(".btn");
    $(note).textContent = "";
    button.disabled = true;
    form.ariaBusy = "true";
    try {
      await work();
    } catch (error) {
      if (error.message === "not-found") {
        forget();
        go(0, quietly);
        note = "f1-e";
      } else if (["taken", "calendar"].includes(error.message)) await load().catch(() => {});
      // The coach may have chosen the date with them on LINE in the meantime.
      else if (error.message === "already-booked" && step === 2 && (await catchUp().catch(() => {}))) return;
      $(note).textContent = say(...(troubles[error.message] ?? troubles.server));
    } finally {
      button.disabled = false;
      form.ariaBusy = "false";
    }
  }
  function loosen() {
    const valid = Object.values(rules).filter(([ok], i) => ok($(Object.keys(rules)[i]))).length;
    const chosen = (picked.day !== undefined) + (picked.time !== undefined);
    const at = [0.056 * valid, 0.36 + 0.14 * ($("slip")?.files.length ? 1 : 0), 0.7 + 0.12 * chosen, 1][step];
    $("stepRail").style.setProperty("--at", at);
  }
  function go(to, quietly) {
    step = to;
    if (to) mark([, "step:pay", "step:date", "booked"][to]);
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
    if (to === 1) offerPlans();
    if (to === 2) lookUp();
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
      if (ticket?.id) await api.update(ticket, details);
      else keep({ offer: $("price").dataset.offer, ...(await api.register({ ...details, offer: $("price").dataset.offer })) });
      keep({ name: `${details.first.trim()} ${details.last.trim()}`, email: details.email.trim() });
      go(1);
    });
  };
  $("f2").onsubmit = (e) => {
    e.preventDefault();
    if (!$("slip") || $("slip").files.length) mark("step:paypage");
    if (!$("slip"))
      return run(e.target, "f2-e", async () => {
        const answer = await api.pay(ticket, plan());
        keep({ asked: Date.now() });
        settle(answer);
      });
    const [file] = $("slip").files;
    if (!file) {
      $("f2-e").textContent = say("แนบรูปสลิปโอนเงินก่อน", "Add your payment slip first");
      return $("slip").focus();
    }
    run(e.target, "f2-e", async () => {
      if (file.size > 8 * 1024 * 1024) throw new Error("slip-size");
      await api.slip(ticket, file);
      keep({ slip: true });
      go(2);
    });
  };

  // Stripe's own page takes the payment, then sends the client back here.
  function settle({ state, url, receipt, paid, owed, due, day, time }) {
    if (state === "paid") {
      keep({ paid: true, receipt, sum: paid, owed, due, ...(day && { day, time }) });
      go(day ? 3 : 2);
    } else if (url) location.assign(url);
    else throw new Error(state === "waiting" ? "waiting" : "unpaid");
  }

  // The whole price, or a deposit first. The server checks this again.
  const baht = (satang) => (satang / 100).toLocaleString("en-US") + say(" บาท", " THB");
  const clock = (ms) => {
    const at = new Date(ms + 7 * 3600e3).toISOString();
    return dayName(at.slice(0, 10), "long") + say(" เวลา ", " at ") + at.slice(11, 16);
  };
  // Someone who has registered keeps the price they saw then, even if the page shows a new one now.
  function showOffer() {
    const [price, deposit] = (ticket?.offer ?? $("price").dataset.offer).split("/").map((n) => n * 100);
    for (const el of document.querySelectorAll("[data-sum]")) el.textContent = baht(el.dataset.sum === "price" ? price : deposit);
    return [price, deposit];
  }
  const plan = () => document.querySelector("[name=plan]:checked")?.value;
  function offerPlans() {
    if (!$("plan")) return;
    const [price, deposit] = showOffer();
    const { hours } = $("plan").dataset;
    const offered = deposit > 0;
    $("planDeposit").hidden = !offered;
    if (offered) $("planRest").textContent = say(`อีก ${baht(price - deposit)} จ่ายก่อนวันนัด ${hours} ชั่วโมง`, `Then ${baht(price - deposit)}, ${hours} hours before your session`);
    document.querySelector(`[name=plan][value=${offered && ticket.plan === "deposit" ? "deposit" : "full"}]`).checked = true;
  }
  $("plan")?.addEventListener("change", () => keep({ plan: plan() }));

  // Someone who has paid and comes back later, in this browser or with their private link, goes on to the date.
  // The answer says whether the page moved on.
  async function catchUp(quietly) {
    const { status, day, time, owed, due, total, payments } = await api.bill(ticket.id, ticket.bill);
    if (status === "cancelled") throw new Error("not-found");
    keep({ paid: true, offer: ticket.offer ?? total / 100 + "/0", receipt: payments[0]?.receipt, sum: payments[0]?.amount, owed, due, ...(day && { day, time }) });
    go(day ? 3 : 2, quietly);
    return !!day;
  }

  const dayName = (day, style) => new Date(day + "T00:00:00Z").toLocaleDateString(say("th-TH", "en-GB"), { timeZone: "UTC", weekday: style, day: "numeric", month: style });
  const moment = () => dayName(ticket.day, "long") + say(" เวลา ", " at ") + ticket.time;
  async function load() {
    $("pickSay").textContent = ticket.slip
      ? say("ได้รับสลิปแล้ว ขอบคุณค่ะ เลือกวันและเวลาที่สะดวกได้เลย", "We have your slip, thank you. Choose a day and time that suit you.")
      : ticket.owed
        ? say("ได้รับมัดจำแล้ว ขอบคุณค่ะ เลือกวันและเวลาที่สะดวกได้เลย", "We have your deposit, thank you. Choose a day and time that suit you.")
        : say("ชำระเงินเรียบร้อย ขอบคุณค่ะ เลือกวันและเวลาที่สะดวกได้เลย", "Your payment is complete, thank you. Choose a day and time that suit you.");
    ({ days } = await api.times());
    if (!days.some((d) => d.day === picked.day && d.times.includes(picked.time))) delete picked.time;
    if (!days.some((d) => d.day === picked.day)) delete picked.day;
    $("pickBody").hidden = !days.length;
    if (!days.length)
      $("pick-e").textContent = say("ตอนนี้ยังไม่มีเวลาว่าง เงินของคุณอยู่กับเราเรียบร้อย ทักโค้ชแก้วทาง LINE OA เพื่อนัดวันได้เลย", "There are no free times right now. Your payment is safe with us. Please message Coach Gaew on LINE OA to set a date.");
    drawPicks();
    loosen();
  }
  const lookUp = () => load().catch(({ message }) => ($("pick-e").textContent = say(...(troubles[message] ?? troubles.server))));
  // Nine days at a time, so that the choice stays small on every screen.
  const SHOWN = 9;
  let from = 0;
  function drawPicks() {
    const at = days.findIndex((d) => d.day === picked.day);
    from = Math.floor(Math.max(at, 0) / SHOWN) * SHOWN;
    drawDays();
    drawTimes();
  }
  function drawDays() {
    $("days").replaceChildren(...days.slice(from, from + SHOWN).map(({ day }) => option("day", day, dayName(day, "short"))));
    $("daysBack").hidden = !from;
    $("daysOn").hidden = from + SHOWN >= days.length;
  }
  for (const [id, by, other] of [["daysBack", -SHOWN, "daysOn"], ["daysOn", SHOWN, "daysBack"]])
    $(id).onclick = () => {
      from += by;
      drawDays();
      if ($(id).hidden) $(other).focus({ preventScroll: true });
    };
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
      warnSoon();
      loosen();
    };
    label.append(input, name);
    return label;
  }
  // After a deposit, a day this close means the rest is due straight away. They should know before they book.
  function warnSoon() {
    if (!ticket.owed || !$("plan") || !picked.day || !picked.time) return;
    if (Date.parse(`${picked.day}T${picked.time}:00+07:00`) - $("plan").dataset.hours * 3600e3 > Date.now()) return;
    $("pick-e").textContent = say(`วันนี้ใกล้แล้ว ถ้าจองเวลานี้ กรุณาจ่ายส่วนที่เหลือ ${baht(ticket.owed)} ทันทีหลังจอง`, `This is very soon. If you book it, please pay the other ${baht(ticket.owed)} straight after booking.`);
  }
  function drawTimes() {
    const day = days.find((d) => d.day === picked.day);
    $("times").replaceChildren(...(day?.times ?? []).map((t) => option("time", t, t)));
    $("timesBox").hidden = !day;
    if (day) $("timesOf").textContent = dayName(day.day, "long");
  }
  $("f3").onsubmit = (e) => {
    e.preventDefault();
    if (!days) return run(e.target, "pick-e", load);
    if (!picked.day || !picked.time) {
      $("pick-e").textContent = say("เลือกทั้งวันและเวลาก่อนจอง", "Choose both a day and a time");
      return;
    }
    run(e.target, "pick-e", async () => {
      keep(await api.book(ticket, picked.day, picked.time));
      go(3);
    });
  };
  function drawDone() {
    showOffer();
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
    $("billName").parentElement.hidden = !ticket.name; // not known when they come back with their link
    $("billState").textContent = paid ? (owed ? say("จ่ายมัดจำแล้ว", "Deposit paid") : say("ชำระแล้ว", "Paid")) : say("รอตรวจสลิป", "Slip being checked");
    $("mail").hidden = !paid || !ticket.email;
    $("mailTo").textContent = ticket.email ?? "";
    $("open").hidden = !paid;
    $("receipt").href = receipt ?? billLink();
    for (const id of ["rest", "billPaid", "billOwed"]) $(id).hidden = !owed;
    if (!owed) return;
    $("receipt").textContent = say("เปิดบิลมัดจำ", "Open the deposit bill");
    $("keepBill").textContent = say("คัดลอกลิงก์ของคุณ", "Copy your private link");
    $("keepNote").textContent = say("ลิงก์นี้ใช้เปิดบิลและจ่ายส่วนที่เหลือ เก็บไว้เฉพาะตัว", "Use the link to open your bills and pay the rest. Keep it to yourself.");
    $("restSum").textContent = baht(owed);
    $("restDue").textContent = ticket.due > Date.now() ? say("จ่ายภายใน", "Pay by ") + clock(ticket.due) : say("ถึงกำหนดแล้ว กรุณาจ่ายวันนี้", "Due now. Please pay today.");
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

  // A private link, /#book=<booking>.<key>, opens the date step. The key leaves the address at once.
  const [, linked, bill] = location.hash.match(/^#book=([\w-]+)\.([\w-]+)$/) ?? [];
  if (linked) {
    history.replaceState(null, "", location.pathname + "#start");
    if (ticket?.id !== linked) ticket = { id: linked, bill, paid: true };
    $("panel").scrollIntoView({ block: "start" });
  }
  // Pick up where this tab left off, or where this browser left off after paying.
  const undated = !ticket?.id && JSON.parse(later.getItem("undated") ?? "null");
  if (undated) ticket = undated;
  const { step: was, id, paid, slip, day } = ticket ?? {};
  const back = new URLSearchParams(location.search).get("pay");
  if (back) history.replaceState(null, "", location.pathname + location.hash);
  try {
    if (id && day) go(3, true);
    else if (id && slip) go(2, true);
    else if (id && paid) {
      go(2, true);
      run($("f3"), "pick-e", () => catchUp(true), true); // the coach may have set a date since
    } else if (undated) {
      // They went to pay and closed the page. Only the server knows whether the money arrived.
      api.payment(ticket).then(
        (answer) => (answer.state === "paid" ? settle(answer) : (ticket = null)),
        ({ message }) => (message === "not-found" ? forget() : (ticket = null)),
      );
    } else if (id && was === 1) {
      go(1, true);
      // Back from the payment page. The address says so, but only the server knows whether money arrived.
      if (back) run($("f2"), "f2-e", async () => settle(await api.payment(ticket)));
    } else {
      if (ticket) forget();
      if (back) $("f1-e").textContent = say("ถ้าชำระเงินไปแล้ว เงินของคุณบันทึกแล้ว ไม่ต้องจ่ายซ้ำ ติดต่อเราเพื่อเลือกวันนัด", "If you have already paid, your payment is saved. Do not pay again. Contact us to choose your date.");
    }
  } catch {
    // What this tab kept no longer fits the page. The first step always works.
    forget();
    go(0, true);
  }
}
