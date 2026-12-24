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
  if (forCoach) say(!(await p.locator(".chat").count()), "no client chats on the page for the coach");
  else say((await p.evaluate(async () => { for (const i of document.querySelectorAll(".chat img")) { i.scrollIntoView(); await i.decode(); } return [...document.querySelectorAll(".chat img")].filter((i) => i.naturalWidth > 200 && i.getBoundingClientRect().height > 150).length; })) === 3, "the private preview shows the reviews section filled in");
  say(await p.evaluate(() => { const at = [...document.querySelectorAll("footer nav a")].map((a) => a.getBoundingClientRect()); return at.every((a, i) => !i || (a.top >= at[i - 1].bottom - 1 && a.left === at[0].left)); }), "footer menu: one link on each line");
  await shows("price", "#price .sum strong", "15,900");
  await shows("deposit of 5,000 as an option", "#price .split", "5,000");
  for (const id of await p.evaluate(() => [...document.querySelectorAll("#faq details")].map((_, i) => i + 1))) if (id === 1) await shows("FAQs", "#faq summary");
  await shows("footer with cookie settings", "#cookiesAgain");
  await shows("footer with privacy policy and terms", "footer .legal a");

  await shows("LINE OA note beside the times", "#f3", "LINE OA");
  // The next 30 days, nine at a time, and LINE for every other day.
  say((await p.locator("#days label").count()) === 9 && !(await p.locator("#daysBack").isVisible()), "nine days to choose from at first");
  let pages = 1;
  while (await p.locator("#daysOn").isVisible()) {
    await p.click("#daysOn");
    pages++;
  }
  await p.locator("#days label").last().click();
  say(pages === 3, "clients can book up to 30 days ahead", `${pages} pages`);
  await p.click("#times label:nth-child(1)");
  const farDay = await p.locator("#timesOf").innerText();
  await p.click("#pickGo");
  say((await p.locator("#f1 .chosen b").innerText()).startsWith(farDay), "the last day can be booked", farDay);
  await p.click('#f1 [data-back="0"]');
  await p.waitForTimeout(200);
  say(await p.locator("#days input:checked").count(), "going back still shows the day that was chosen");
  await shows("anyone who needs another day is sent to LINE", ".other", "LINE OA");
  say(!(await p.locator("#month, #f5, #other").count()), "no month calendar and no request form");
  const swap = (what) => p.evaluate(what);
  for (const [times, what] of [[() => { window.kept = api.times; api.times = async () => ({ days: [] }); }, "with nothing free, LINE is still there"], [() => { api.times = async () => { throw new Error("offline"); }; }, "when the times cannot be read, the page says so"]]) {
    await swap(times);
    await p.evaluate(() => document.querySelector('#f1 [data-back="0"]').click());
    await p.waitForTimeout(200);
    say(await p.evaluate(() => document.getElementById("pick-e").textContent && document.querySelector(".other").checkVisibility()), what);
  }
  await swap(() => { api.times = window.kept; document.querySelector('#f1 [data-back="0"]').click(); });
  await p.waitForSelector("#days label");
  while (await p.locator("#daysBack").isVisible()) await p.click("#daysBack");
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

  // The days never stay blank, whatever the browser allows or remembers from before.
  for (const [before, what] of [
    [() => { for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get() { throw new Error("refused"); } }); }, "the days show in a browser that refuses storage"],
    [() => { try { sessionStorage.setItem("booking", JSON.stringify({ step: 3, day: "2026-01-05", time: "10:00" })); } catch {} }, "the days show when an old booking no longer fits"],
  ]) {
    const again = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await again.addInitScript(before);
    await again.goto(at(page));
    await again.locator("#panel").scrollIntoViewIfNeeded();
    await again.waitForTimeout(500);
    say((await again.locator("#days label").count()) === 9 && (await again.locator("#days").isVisible()), what);
    await again.close();
  }
  const bare = await (await browser.newContext({ viewport: { width, height } })).newPage();
  await bare.route(/site-\w+\.js/, (route) => route.abort());
  await bare.goto(at(page));
  say((await bare.locator("#days").innerText()).trim() && !(await bare.locator("#daysOn").isVisible()), "if the page did not load fully, it says what to do");
  await bare.close();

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
