{
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  let lang = "th";
  let step = 0;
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
    $("track").ariaLabel = say("รีวิว", "Reviews");
    document.title = say("Emo-Dtox ดีท็อกซ์อารมณ์กับโค้ชส่วนตัว", "Emo-Dtox private emotional detox coaching");
    const price = CONFIG.price ? "฿" + CONFIG.price.toLocaleString("en-US") : say("฿ รอระบุราคา", "฿ price to be set");
    $("cost").textContent = $("amount").textContent = price;
    $("payee").textContent = CONFIG.payee || say("ชื่อบัญชี: รอระบุ", "Account name: to be set");
    for (const [key, th, en] of contacts) $("c-" + key).textContent = CONFIG.contact[key] || say(th, en);
    $("coachName").textContent = CONFIG.coach ? CONFIG.coach[lang] : say("ชื่อโค้ช: รอระบุ", "Coach name: to be set");
    labelImages();
    drawPicks();
    drawSigns();
    if (step === 3) drawDone();
    for (const id of touched) check(id);
    if ($("pick-e").textContent) $("pick-e").textContent = pickError();
  }

  $("lang").onclick = () => {
    lang = say("en", "th");
    render();
  };

  // The thread in the hero pulls straight when the button is touched or the page scrolls.
  const heroThread = new Thread($("heroThread"), { tail: 900, fade: 1, start: -0.35 });
  let pulled = false;
  const pullHero = () => heroThread.to(pulled ? 1 : Math.min(scrollY / 500, 1));
  for (const [event, on] of [["pointerenter", true], ["focus", true], ["pointerleave", false], ["blur", false]]) {
    $("heroBtn").addEventListener(event, () => {
      pulled = on;
      pullHero();
    });
  }
  addEventListener("scroll", pullHero, { passive: true });
  pullHero();

  // Naming a feeling loosens the thread under the four signs.
  const signThread = new Thread($("signThread"));
  const signs = [...document.querySelectorAll(".sign")];
  function drawSigns() {
    const count = signs.filter((b) => b.ariaPressed === "true").length;
    signThread.to([0, 0.35, 0.6, 0.8, 1][count]);
    $("signText").textContent = [
      say("ใจตอนนี้อาจยุ่งเหยิงแบบนี้", "It might feel like this inside right now."),
      say("ขอบคุณที่บอกกันนะ", "Thank you for telling us."),
      say("เห็นไหม เริ่มคลายแล้ว", "See, it is starting to loosen."),
      say("ค่อย ๆ คลายไปทีละนิด", "A little looser each time."),
      say("แบกมาเยอะเลย วางไว้ตรงนี้ก่อนได้นะ", "That is a lot to carry. You can set it down here."),
    ][count];
    $("signLink").hidden = !count;
  }
  for (const b of signs) {
    b.onclick = () => {
      b.ariaPressed = String(b.ariaPressed !== "true");
      drawSigns();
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
  for (const el of document.querySelectorAll(".slot, h1, h2, .stages, .contact")) arrive.observe(el);

  // Reviews
  const track = $("track");
  const turn = (by) => track.scrollBy({ left: by * track.clientWidth, behavior: "smooth" });
  for (const b of document.querySelectorAll("[data-turn]")) b.onclick = () => turn(+b.dataset.turn);
  track.onkeydown = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by) {
      e.preventDefault();
      turn(by);
    }
  };

  // Register, pay, book
  const picked = {};
  const panes = ["f1", "f2", "f3", "f4"].map($);
  const stepThread = new Thread($("stepThread"));
  function loosen() {
    const valid = Object.values(rules).filter(([ok], i) => ok($(Object.keys(rules)[i]))).length;
    const chosen = (picked.days !== undefined) + (picked.times !== undefined);
    stepThread.to([0.08 * valid, 0.45 + 0.1 * $("slip").files.length, 0.62 + 0.12 * chosen, 1][step]);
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

  render();
}
