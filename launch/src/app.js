{
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (id) => document.getElementById(id);
  const say = (th, en) => (document.documentElement.lang === "en" ? en : th);
  let step = 0;

  const emotions = new Emotions($("release"), { say, still });
  $("release").addEventListener("design", (e) => emotions.show(e.detail));
  emotions.draw();

  // Pictures and headings arrive once, when they scroll into view.
  const arrive = new IntersectionObserver(
    (seen) => {
      for (const { target, isIntersecting } of seen) {
        if (!isIntersecting) continue;
        target.classList.add("in");
        arrive.unobserve(target);
      }
    },
    { threshold: 0.2 },
  );
  for (const el of document.querySelectorAll(".slot, h1, h2, #flow, #note, .process ol, .outcome ul, .reviews ul, .contact")) arrive.observe(el);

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

  // Register, pay, book. The step is kept in this tab, because phones often reload
  // the page after a trip to the banking app.
  const picked = {};
  let ticket = JSON.parse(sessionStorage.getItem("booking") ?? "null");
  let days;
  const keep = (more) => sessionStorage.setItem("booking", JSON.stringify((ticket = { ...ticket, ...more })));
  const panes = ["f1", "f2", "f3", "f4"].map($);

  const troubles = {
    offline: ["เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง", "No connection. Check your internet and press again."],
    "slow-down": ["ส่งถี่เกินไป รอหนึ่งนาทีแล้วกดอีกครั้ง", "Too many tries. Wait a minute and press again."],
    taken: ["เวลานี้เพิ่งมีคนจองไป เลือกเวลาอื่นได้เลย", "Someone has just taken that time. Please choose another."],
    calendar: ["ตอนนี้ดูเวลาว่างไม่ได้ อีกสักครู่กดอีกครั้ง ข้อมูลที่ส่งแล้วยังอยู่ครบ", "We cannot see the free times right now. Press again in a moment. What you have sent is safe."],
    "slip-type": ["ไฟล์นี้เปิดไม่ได้ ใช้รูป JPG, PNG, WebP หรือ HEIC", "We cannot open that file. Use a JPG, PNG, WebP or HEIC picture."],
    "slip-size": ["รูปใหญ่เกิน 8 MB ลองส่งเป็นภาพหน้าจอ", "That picture is over 8 MB. Try a screenshot instead."],
    full: ["ตอนนี้ยังไม่มีเวลาว่าง เราจึงยังไม่รับเงิน กรุณาติดต่อเรา", "There are no free times right now, so we are not taking payment yet. Please contact us."],
    unpaid: ["ยังไม่มีการชำระเงิน กดชำระเงินเมื่อพร้อม", "Nothing has been paid yet. Press the button when you are ready."],
    waiting: ["ธนาคารกำลังยืนยันการชำระเงิน ไม่ต้องจ่ายซ้ำ อีกสักครู่กดปุ่มนี้อีกครั้ง", "Your bank is still confirming the payment. Do not pay again. Press the button again in a moment."],
    "not-paid": ["ชำระเงินก่อน แล้วจึงเลือกเวลา", "Please pay first, then choose a time."],
    "no-slip": ["ส่งรูปสลิปก่อน แล้วจึงเลือกเวลา", "Send your slip first, then choose a time."],
    "already-booked": ["การจองนี้เสร็จแล้ว หากต้องการแก้ไข กรุณาติดต่อเรา", "This booking is already complete. Contact us to change it."],
    "not-found": ["ไม่พบการจองนี้แล้ว กรุณาลงทะเบียนใหม่", "We can no longer find this booking. Please register again."],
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
      if (error.message === "not-found") {
        ticket = null;
        sessionStorage.removeItem("booking");
      }
      if (error.message === "taken" || error.message === "calendar") await load().catch(() => {});
      $(note).textContent = say(...(troubles[error.message] ?? troubles.server));
    } finally {
      button.disabled = false;
      form.ariaBusy = "false";
    }
  }
  function loosen() {
    const valid = Object.values(rules).filter(([ok], i) => ok($(Object.keys(rules)[i]))).length;
    const chosen = (picked.day !== undefined) + (picked.time !== undefined);
    const at = [0.06 * valid, 0.36 + 0.14 * ($("slip")?.files.length || ticket?.slip || ticket?.paid ? 1 : 0), 0.7 + 0.12 * chosen, 1][step];
    $("stepRail").style.setProperty("--at", at);
  }
  function go(to, quietly) {
    step = to;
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
    if (to === 2)
      load().then(
        () => ($("unsure").hidden = !days.length) && ($("pick-e").textContent = ticket.paid
          ? say("ตอนนี้ยังไม่มีเวลาว่าง เราได้รับเงินของคุณแล้ว กรุณาติดต่อเราเพื่อหาเวลา", "There are no free times right now. We have your payment. Please contact us to find a time.")
          : say("ตอนนี้ยังไม่มีเวลาว่าง เราได้รับสลิปของคุณแล้ว กรุณาติดต่อเราเพื่อหาเวลา", "There are no free times right now. We have your slip. Please contact us to find a time.")),
        ({ message }) => ($("pick-e").textContent = say(...(troubles[message] ?? troubles.server))),
      );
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
      else keep(await api.register(details));
      keep({ name: `${details.first.trim()} ${details.last.trim()}` });
      go(ticket.paid ? 2 : 1);
    });
  };
  $("f2").onsubmit = (e) => {
    e.preventDefault();
    if (!$("slip")) return run(e.target, "f2-e", async () => settle(await api.pay(ticket)));
    const [file] = $("slip").files;
    if (!file && !ticket.slip) {
      $("f2-e").textContent = say("แนบรูปสลิปโอนเงินก่อน", "Add your payment slip first");
      return $("slip").focus();
    }
    run(e.target, "f2-e", async () => {
      if (file?.size > 8 * 1024 * 1024) throw new Error("slip-size");
      if (file) await api.slip(ticket, file);
      keep({ slip: true });
      go(2);
    });
  };

  // Stripe's own page takes the payment, then sends the client back here.
  function settle({ state, url, receipt }) {
    if (state === "paid") {
      keep({ paid: true, receipt });
      go(2);
    } else if (url) location.assign(url);
    else throw new Error(state === "waiting" ? "waiting" : "unpaid");
  }

  const dayName = (day, style) => new Date(day + "T00:00:00Z").toLocaleDateString(say("th-TH", "en-GB"), { timeZone: "UTC", weekday: style, day: "numeric", month: style });
  async function load() {
    ({ days } = await api.times());
    if (!days.some((d) => d.day === picked.day && d.times.includes(picked.time))) delete picked.time;
    if (!days.some((d) => d.day === picked.day)) delete picked.day;
    $("soonest").textContent = days.length
      ? say("เวลาว่างเร็วที่สุด: ", "Next free time: ") + dayName(days[0].day, "short") + say(" เวลา ", " at ") + days[0].times[0]
      : say("ตอนนี้ยังไม่มีเวลาว่าง กรุณาติดต่อเราก่อนชำระเงิน", "There are no free times right now. Please contact us before you pay.");
    drawPicks();
  }
  function drawPicks() {
    const draw = (key, items, name) =>
      $(key + "s").replaceChildren(
        ...items.map((value) => {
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
          label.append(input, name(value));
          return label;
        }),
      );
    const drawTimes = () => draw("time", days.find((d) => d.day === picked.day)?.times ?? [], (t) => t);
    draw("day", days.map((d) => d.day), (d) => dayName(d, "short"));
    drawTimes();
    $("timesBox").hidden = !picked.day;
  }
  $("days").addEventListener("change", () => ($("timesBox").hidden = false));
  $("f3").onsubmit = (e) => {
    e.preventDefault();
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
    $("doneTitle").textContent = dayName(ticket.day, "long") + say(" เวลา ", " at ") + ticket.time;
    const { paid, receipt } = ticket;
    $("doneText").textContent = paid
      ? say("ชำระเงินเรียบร้อย นัดของคุณยืนยันแล้ว", "Your payment is complete and your session is confirmed.")
      : say(
          "เรากันเวลานี้ไว้ให้คุณแล้ว เมื่อตรวจสอบการชำระเงินเสร็จ เราจะยืนยันนัดกับคุณทางเบอร์มือถือหรืออีเมล",
          "This time is held for you. Once your payment is checked, we will confirm by phone or email.",
        );
    $("billNo").textContent = "GA-" + ticket.id.slice(0, 8).toUpperCase();
    $("billName").textContent = ticket.name ?? "";
    $("billState").textContent = paid ? say("ชำระแล้ว", "Paid") : say("รอตรวจสลิป", "Slip being checked");
    $("receipt").hidden = !receipt;
    if (receipt) $("receipt").href = receipt;
  }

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
  if (ticket?.step) go(ticket.step, true);
  // Back from the payment page. The address says so, but only the server knows whether money arrived.
  const back = new URLSearchParams(location.search).get("pay");
  if (back) {
    history.replaceState(null, "", location.pathname + location.hash);
    if (ticket?.step === 1) run($("f2"), "f2-e", async () => settle(await api.payment(ticket)));
    else if (!ticket) $("f1-e").textContent = say("ถ้าชำระเงินไปแล้ว ไม่ต้องลงทะเบียนหรือจ่ายซ้ำ ติดต่อเราเพื่อเลือกเวลาได้เลย", "If you have already paid, do not register or pay again. Contact us and we will find your time.");
  }
  new IntersectionObserver(
    ([{ isIntersecting }], watch) => {
      if (!isIntersecting) return;
      watch.disconnect();
      load().catch(() => {});
    },
    { rootMargin: "600px" },
  ).observe($("panel"));
}
