{
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  let lang = "th";
  let step = 0;
  const description = document.querySelector("meta[name=description]");
  description.dataset.contentTh = description.content;
  const say = (th, en) => (lang === "th" ? th : en);

  // Image slots: swap the note for the picture once the file exists.
  const slots = [...document.querySelectorAll(".slot")];
  for (const slot of slots) {
    const img = new Image();
    img.onload = () => {
      slot.replaceChildren(img);
      labelImages();
    };
    img.src = slot.dataset.img;
  }
  function labelImages() {
    for (const slot of slots) {
      const img = slot.querySelector("img");
      if (img) img.alt = say(slot.dataset.altTh, slot.dataset.altEn);
    }
  }

  // Language: Thai is in the HTML, English sits beside it in data-en.
  const texts = [...document.querySelectorAll("[data-en]")];
  for (const el of texts) el.dataset.th = el.textContent;

  const contacts = [
    ["phone", "รอระบุเบอร์โทร", "Number to be set"],
    ["email", "รอระบุอีเมล", "Email to be set"],
    ["address", "รอระบุสถานที่", "Address to be set"],
    ["line", "รอระบุ LINE ID", "LINE ID to be set"],
    ["social", "รอระบุ Facebook และ Instagram", "Facebook and Instagram to be set"],
  ];

  function render() {
    root.lang = lang;
    for (const el of texts) el.textContent = el.dataset[lang];
    $("lang").textContent = say("EN", "ไทย");
    $("lang").lang = say("en", "th");
    $("lang").ariaLabel = say("Switch to English", "เปลี่ยนเป็นภาษาไทย");
    document.querySelector("nav").ariaLabel = say("เมนูหลัก", "Main menu");
    document.title = say("ปล่อยวางอดีต คลายปมในใจ กับโค้ชส่วนตัว 1:1 | Gentle Aura", "Private Emotional Detox Coaching, Thailand | Gentle Aura");
    description.content = description.dataset[lang === "en" ? "contentEn" : "contentTh"];
    const price = CONFIG.price.toLocaleString("en-US") + say(" บาท", " THB");
    for (const el of document.querySelectorAll(".price")) el.textContent = price;
    $("payee").textContent = CONFIG.payee || say("ชื่อบัญชี: รอระบุ", "Account name: to be set");
    for (const [key, th, en] of contacts) {
      for (const el of document.querySelectorAll(`[data-contact=${key}]`)) el.textContent = CONFIG.contact[key] || say(th, en);
    }
    labelImages();
    drawPicks();
    emotions.draw();
    if (step === 3) drawDone();
    for (const id of touched) check(id);
    if ($("pick-e").textContent) $("pick-e").textContent = pickError();
  }

  $("lang").onclick = () => {
    lang = say("en", "th");
    render();
  };

  const emotions = new Emotions($("release"), { say, still });
  $("release").addEventListener("design", (e) => emotions.show(e.detail));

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
  for (const el of document.querySelectorAll(".slot, h1, h2, #flow, #note, .process ol, .outcome, .reviews ul, .contact")) arrive.observe(el);

  // Client messages open large, one at a time.
  let next;
  const read = (group, i) => {
    const picture = group[i].querySelector("img");
    if (!picture) return;
    $("readerImage").src = picture.src;
    $("readerImage").alt = picture.alt;
    $("reader").classList.toggle("wide", group[i].matches(".certificate"));
    $("readerNext").hidden = group.length < 2;
    next = () => read(group, (i + 1) % group.length);
    if (!$("reader").open) $("reader").showModal();
    $("reader").scrollTop = 0;
  };
  for (const kind of [".chat", ".certificate"]) {
    const group = [...document.querySelectorAll(kind)];
    group.forEach((button, i) => (button.onclick = () => read(group, i)));
  }
  $("readerNext").onclick = () => next();
  $("readerClose").onclick = () => $("reader").close();
  $("reader").onclick = (e) => {
    if (e.target === $("reader")) $("reader").close();
  };

  // Register, pay, book
  const picked = {};
  const panes = ["f1", "f2", "f3", "f4"].map($);
  function loosen() {
    const valid = Object.values(rules).filter(([ok], i) => ok($(Object.keys(rules)[i]))).length;
    const chosen = (picked.days !== undefined) + (picked.times !== undefined);
    const at = [0.06 * valid, 0.36 + 0.14 * $("slip").files.length, 0.7 + 0.12 * chosen, 1][step];
    $("stepRail").style.setProperty("--at", at);
  }
  function go(to) {
    step = to;
    panes.forEach((p, i) => (p.hidden = i !== to));
    [...$("steps").children].forEach((li, i) => {
      li.classList.toggle("done", i < to);
      i === to ? li.setAttribute("aria-current", "step") : li.removeAttribute("aria-current");
    });
    loosen();
    if (to === 3) {
      drawDone();
      setTimeout(() => celebrate($("stepRail")), 650);
    }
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
  $("slip").onchange = loosen;

  $("f1").onsubmit = (e) => {
    e.preventDefault();
    const bad = Object.keys(rules).filter((id) => !check(id));
    bad.length ? $(bad[0]).focus() : go(1);
  };
  $("f2").onsubmit = (e) => {
    e.preventDefault();
    go(2);
  };

  // Booking days start tomorrow and skip the days the coach is closed.
  const days = [];
  for (let i = 1; i <= CONFIG.daysAhead; i++) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + i);
    if (CONFIG.openDays.includes(d.getDay())) days.push(d);
  }
  const dayName = (d, weekday) => d.toLocaleDateString(say("th-TH", "en-GB"), { weekday, day: "numeric", month: weekday });
  function drawPicks() {
    const draw = (key, items) => {
      $(key).replaceChildren(
        ...items.map((text, i) => {
          const label = document.createElement("label");
          const input = Object.assign(document.createElement("input"), { type: "radio", name: key, checked: picked[key] === i });
          input.onchange = () => {
            picked[key] = i;
            loosen();
            $("pick-e").textContent = "";
          };
          label.append(input, text);
          return label;
        }),
      );
    };
    draw("days", days.map((d) => dayName(d, "short")));
    draw("times", CONFIG.times);
  }
  const pickError = () => say("เลือกทั้งวันและเวลาก่อนจอง", "Choose both a day and a time");
  $("f3").onsubmit = (e) => {
    e.preventDefault();
    if (picked.days === undefined || picked.times === undefined) $("pick-e").textContent = pickError();
    else go(3);
  };
  function drawDone() {
    const when = dayName(days[picked.days], "long") + say(" เวลา ", " at ") + CONFIG.times[picked.times];
    $("doneTitle").textContent = when;
    $("doneText").textContent = say(
      "เมื่อตรวจสอบการชำระเงินแล้ว เราจะยืนยันนัดกับคุณทางเบอร์มือถือหรืออีเมล",
      "Once your payment is checked, we will confirm by phone or email.",
    );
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

  render();
}
