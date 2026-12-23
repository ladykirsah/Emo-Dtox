{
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
    for (const [key, th, en] of contacts) $("c-" + key).textContent = CONFIG.contact[key] || say(th, en);
    labelImages();
    drawPicks();
    drawRelease();
    if (step === 3) drawDone();
    for (const id of touched) check(id);
    if ($("pick-e").textContent) $("pick-e").textContent = pickError();
  }

  $("lang").onclick = () => {
    lang = say("en", "th");
    render();
  };

  // The first screen: pull the thread, tap it, or scroll.
  $("inner").inert = true;
  new Opening({
    frame: $("open"),
    stage: $("stage"),
    veil: $("veil"),
    up: document.querySelector(".word.up"),
    down: document.querySelector(".word.down"),
    pull: $("pull"),
    onOpen() {
      $("inner").inert = false;
      if (document.activeElement === $("pull") || document.activeElement === document.body) $("inner").querySelector("h1").focus({ preventScroll: true });
      $("outer").inert = true;
    },
  });

  // Five knots: each one unties into its flower.
  const narrow = matchMedia("(max-width: 56rem)");
  const knots = [...document.querySelectorAll(".knot")];
  const threads = new Map(knots.map((b, i) => [b, new Thread(b.querySelector(".thread"), { loops: 4.5 + (i % 3) * 0.7, tall: () => narrow.matches })]));
  const replies = {
    anger: ["โกรธได้ แล้วก็ค่อย ๆ วางได้", "It is fine to be angry, and fine to put it down."],
    sadness: ["ความเศร้าก็มีที่ให้ไหลออก", "Sadness has somewhere to go too."],
    fear: ["กลัวอยู่ ก็ยังก้าวต่อได้", "You can be afraid and still move."],
    guilt: ["ให้อภัยตัวเองได้นะ", "You are allowed to forgive yourself."],
    hurt: ["เจ็บมานาน พักตรงนี้ก่อน", "It has hurt for a while. Rest here a moment."],
  };
  let lastKnot = null;
  function drawRelease() {
    const count = knots.filter((b) => b.ariaPressed === "true").length;
    $("after").hidden = count < knots.length;
    $("releaseText").textContent = !lastKnot
      ? ""
      : count === knots.length
        ? say("ปมเดิม กลายเป็นสวนของคุณ", "The same knots, now a garden.")
        : say(...replies[lastKnot]);
  }
  for (const b of knots) {
    b.onclick = () => {
      const untied = b.ariaPressed !== "true";
      b.ariaPressed = String(untied);
      threads.get(b).to(untied ? 1 : 0);
      if (untied) lastKnot = b.dataset.key;
      drawRelease();
    };
  }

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
  for (const el of document.querySelectorAll(".slot, h1, h2, .hour, .arch, .outcome ul, .reviews ul, .contact")) arrive.observe(el);

  // Register, pay, book
  const picked = {};
  const panes = ["f1", "f2", "f3", "f4"].map($);
  const stepThread = new Thread($("stepThread"));
  function loosen() {
    const valid = Object.values(rules).filter(([ok], i) => ok($(Object.keys(rules)[i]))).length;
    const chosen = (picked.days !== undefined) + (picked.times !== undefined);
    const at = [0.06 * valid, 0.36 + 0.14 * $("slip").files.length, 0.7 + 0.12 * chosen, 1][step];
    stepThread.to(at);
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
      setTimeout(() => celebrate($("stepThread")), 650);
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
