// Everything L asked for on the client pages, checked by looking at a built preview the way a visitor would.
// Run it before every update:  node test/requests.mjs demo   (or: share)
// When L asks for something new, add a line here first.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const folder = process.argv[2] ?? "demo";
const forCoach = folder === "share";
const at = (page) => pathToFileURL(resolve(folder, page)).href;
const browser = await chromium.launch();
let failed = 0;
const say = (ok, what, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : ` ${more}`}`);
};

for (const [lang, page, width, height] of [["th", "index.html", 1360, 730], ["th", "index.html", 390, 800], ["en", "en/index.html", 1360, 730], ["en", "en/index.html", 390, 800]]) {
  console.log(`\n${lang}, ${width} wide`);
  const th = lang === "th";
  const p = await (await browser.newContext({ viewport: { width, height } })).newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto(at(page));
  await p.waitForTimeout(600);

  // Really on screen: scrolled to, with a size, and neither it nor anything around it see-through or clipped away.
  const shows = async (what, selector, text) => {
    const el = p.locator(selector, text ? { hasText: text } : undefined).first();
    if (!(await el.count())) return say(false, what, "is not on the page");
    await el.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
    const seen = () =>
      el.evaluate((e) => {
        const box = e.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) return "has no size";
        if (e.tagName === "IMG" && !e.naturalWidth) return "has no picture";
        for (let a = e; a; a = a.parentElement) {
          const { opacity, visibility, clipPath } = getComputedStyle(a);
          if (opacity < 0.95 || visibility !== "visible" || /^inset\(.*[1-9]/.test(clipPath)) return "is hidden";
        }
        return "";
      });
    let why = await seen();
    for (let i = 0; why && i < 12; i++) {
      await p.waitForTimeout(250);
      why = await seen();
    }
    say(!why, what, why);
  };

  const [no, yes] = await p.evaluate(() => ["cookiesNo", "cookiesYes"].map((i) => { const b = document.getElementById(i).getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; }));
  say(no === yes, "cookie question: declining is as easy as accepting", `${no} and ${yes}`);
  await p.click("#cookiesNo");

  await shows("name Gentle Aura", "header", "Gentle Aura");
  if (width > 1000) {
    const menu = (await p.locator("header nav a:not(.btn,.lang)").allInnerTexts()).map((s) => s.trim());
    const want = th ? ["อารมณ์", "โค้ช", "รีวิว", "เซสชัน", "คำถามที่พบบ่อย"] : ["Emotions", "Coach", "Reviews", "Session", "FAQs"];
    say(want.every((w, i) => menu[i] === w), "menu: emotions, coach, reviews, session, FAQs", menu.join(", "));
  }
  for (const id of ["faq", "release", "coach", "reviews", "price"]) {
    if (width < 1000) {
      await p.click(".menu");
      const links = await p.locator("header nav a").evaluateAll((all) => all.filter((a) => a.checkVisibility() && a.getBoundingClientRect().height >= 44).length);
      if (links !== 5) say(false, "phone menu opens with five links", `${links} links`);
    }
    await p.click(`header nav a[href="#${id}"]`);
    const there = await p.waitForFunction((id) => !menu.matches(":popover-open") && Math.abs(document.getElementById(id).getBoundingClientRect().top) < 200, id, { timeout: 4000 }).catch(() => null);
    say(there, `menu goes to ${id}`);
  }
  say(await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].every((a) => a.hash.length < 2 || document.querySelector(a.hash))), "every link on the page leads somewhere");
  const order = await p.evaluate(() => [...document.querySelectorAll("section[id]")].map((s) => s.id).join(" "));
  say(order.endsWith("coach reviews price start faq"), "order: coach, reviews, session, register, FAQs", order);

  await shows("graphic of how the detox works", "#flow svg");
  await shows("five emotions", ".release .emotion strong", th ? "โกรธ" : "Anger");
  for (const line of th ? ["ใจเบาลง", "ใจเย็นขึ้น", "ตัดสินใจได้", "ใจดีกับตัวเอง", "มีแรงเริ่มต้น"] : ["A lighter heart", "More patience", "Clearer decisions", "More kindness", "Energy to begin"]) await shows(`what you may notice: ${line}`, ".outcome li h3", line);
  await shows("coach's name", ".coach .name", th ? "ธนิตา ปิติวรรณ" : "Thanita Pitiwan");
  await shows("certificate picture", ".certificate img");
  await p.click(".certificate");
  say(await p.evaluate(() => reader.open && readerImage.naturalWidth > 1000), "certificate opens large");
  await p.click("#readerClose");
  await shows("coach's message", "#note p", "A Safe Space for Change");
  await shows("reviews", "#reviews h2 span");
  say(!(await p.locator(".chat").count()), "no client chats until the clients agree");
  await shows("price", "#price .sum strong", "15,900");
  await shows("deposit of 5,000 as an option", "#price .split", "5,000");
  for (const id of await p.evaluate(() => [...document.querySelectorAll("#faq details")].map((_, i) => i + 1))) if (id === 1) await shows("FAQs", "#faq summary");
  await shows("footer with cookie settings", "#cookiesAgain");
  await shows("footer with privacy policy and terms", "footer .legal a");

  await shows("LINE OA note beside the times", "#f3", "LINE OA");
  // Every way a client's days may not fit: later on, none at all, already paid, nothing free, no connection.
  const near = await p.locator("#days label").count();
  await p.click("#later");
  await shows("later dates open in a month calendar", "#dates label");
  let months = 1;
  while (await p.locator("#monthOn").isEnabled()) {
    await p.click("#monthOn");
    months++;
  }
  say(near <= 8 && months >= 3, "clients can look about three months ahead", `${near} near days, ${months} months`);
  say(await p.evaluate(() => [...document.querySelectorAll("#dates label")].every((l) => l.getBoundingClientRect().height >= 44)), "calendar days are big enough to tap");
  await p.locator("#dates label").last().click();
  await p.click("#times label:nth-child(1)");
  const farDay = await p.locator("#timesOf").innerText();
  await p.click("#pickGo");
  say((await p.locator("#f1 .chosen b").innerText()).startsWith(farDay), "a day months ahead can be booked", farDay);
  await p.click('#f1 [data-back="0"]');
  say(await p.locator("#dates input:checked").count(), "going back still shows the later day that was chosen");
  await p.click("#soon");
  await p.waitForSelector("#later");
  await shows("a way to ask when no time suits", "#other");
  await p.click("#other");
  await p.click("#f5 .btn");
  say((await p.locator("#askWish-e").innerText()) && (await p.locator("#askName-e").innerText()) && (await p.locator("#askContact-e").innerText()) && (await p.locator("#askConsent-e").innerText()), "the request says what is missing");
  await p.click("#askDays label:nth-child(3)");
  await p.click("#askTimes label:nth-child(3)");
  await p.fill("#askName", "มะลิ");
  await p.fill("#askContact", "mali.line");
  await p.check("#askConsent");
  await p.click("#f5 .btn");
  await shows("the request for another time is sent, with nothing to pay", "#asked h3");
  await p.click("#asked [data-pick]");
  const swap = (what) => p.evaluate(what);
  await swap(() => { window.kept = api.times; api.times = async () => ({ days: [] }); });
  await p.click("#other");
  await p.click("#f5 [data-pick]");
  await p.waitForTimeout(200);
  say(await p.evaluate(() => pickBody.hidden && document.getElementById("pick-e").textContent && other.checkVisibility()), "with nothing free at all, the way to ask is still there");
  await swap(() => { api.times = async () => { throw new Error("offline"); }; });
  await p.click("#other");
  await p.click("#f5 [data-pick]");
  await p.waitForTimeout(200);
  say(await p.evaluate(() => document.getElementById("pick-e").textContent && other.checkVisibility()), "when the times cannot be read, the page says so");
  await swap(() => { api.times = window.kept; });
  await p.click("#other");
  await p.click("#f5 [data-pick]");
  await p.waitForSelector("#days label");
  await p.click("#days label:nth-child(4)");
  await p.click("#times label:nth-child(1)");
  await p.click("#pickGo");
  await shows("message box asks what they want to tell Kaew first", 'label[for="message"]', th ? "รู้สึกอยากเล่าอะไรให้แก้วฟังก่อนเราเจอกันไหมคะ" : "");
  for (const [id, value] of [["first", "มะลิ"], ["last", "ตัวอย่าง"], ["phone", "0812345678"], ["email", "mali@example.com"]]) await p.fill("#" + id, value);
  await p.check("#consent");
  await p.click("#f1 .btn");
  await p.waitForTimeout(500);
  await shows("payment comes after time and details, with a deposit choice", "#planDeposit");
  await p.click("#planDeposit");
  await p.click("#f2 .btn");
  await p.waitForTimeout(1500);
  await shows("booking confirmed at the end", "#f4 h3");
  await shows("bill button after paying", "#receipt");
  const [bill] = await Promise.all([p.context().waitForEvent("page"), p.click("#receipt")]);
  await bill.waitForLoadState();
  say((await bill.locator("body").innerText()).includes("5,000"), "the bill opens at once with the amount paid", bill.url());

  if (forCoach) {
    for (const [i, scene] of [[2, ".breath"], [3, ".pond"], [1, ".lanterns"]]) {
      await p.click(`.options button:nth-of-type(${i})`);
      await p.waitForTimeout(700);
      say(await p.evaluate((s) => [...document.querySelectorAll(".scene")].every((x) => (x.getClientRects().length > 0) === x.matches(s)), scene), `emotions design ${i} can be compared`);
    }
    say(!(await p.locator('a[href*="admin"]').count()), "no way into the back office");
  } else say((await p.locator(".scene").count()) === 1, "only one emotions design");
  say((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "nothing is wider than the screen");
  say(!errors.length, "no errors", errors.join(" "));
  await p.close();
}
await browser.close();
console.log(failed ? `\n${failed} FAILED` : "\nAll there");
process.exit(failed ? 1 : 0);
