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

  // Register, then pay, then book the date.
  say((await p.locator("#steps li").allInnerTexts()).join() === (th ? "ลงทะเบียน,ชำระเงิน,เลือกวันนัด" : "Register,Pay,Book date"), "the order is register, pay, book date");
  await shows("the form comes first", "#f1 #first");
  await shows("message box asks what they want to tell Gaew first", 'label[for="message"]', th ? "รู้สึกอยากเล่าอะไรให้แก้วฟังก่อนเราเจอกันไหมคะ" : "");
  const register = async (q) => {
    for (const [id, value] of [["first", "มะลิ"], ["last", "ตัวอย่าง"], ["phone", "0812345678"], ["email", "mali@example.com"]]) await q.fill("#" + id, value);
    await q.check("#consent");
    await q.click("#f1 .btn");
    await q.waitForSelector("#f2:not([hidden])");
  };
  await register(p);
  await shows("payment comes after the details, with a deposit choice", "#planDeposit");
  await shows("it says the date is chosen right after paying", "#f2 .then");
  const clear = () => p.evaluate(() => { const at = [...document.querySelectorAll("#f2 .pay p, #f2 .then, #f2 .draft")].map((e) => e.getBoundingClientRect()); return at.every((a, i) => !i || a.top >= at[i - 1].bottom - 1); });
  say(await clear(), "no text runs over other text at the payment step");
  await p.click("#planDeposit");
  await p.click("#f2 .btn");
  await p.waitForSelector("#days label");
  await shows("after paying, the date is chosen", "#f3 h3");
  await shows("it says the deposit has arrived", "#pickSay", th ? "ได้รับมัดจำแล้ว" : "deposit");
  await shows("anyone unsure or needing another day is sent to LINE", ".other", "LINE OA");

  // Closing the page after paying loses nothing.
  const later = await p.context().newPage();
  await later.goto(at(page));
  await later.waitForSelector("#days label");
  say(await later.locator("#f3").isVisible(), "someone who paid and closed the page comes back to choosing the date");
  await later.goto(at(page.replace("index", "bill")) + "#demo.demo");
  await later.click("#billBook");
  await later.waitForSelector("#days label");
  say((await later.locator("#f3").isVisible()) && !later.url().includes("demo.demo"), "their private link leads there too, and the key leaves the address");
  await later.close();

  // The next 30 days, nine at a time, and LINE for every other day.
  say((await p.locator("#days label").count()) === 9 && !(await p.locator("#daysBack").isVisible()), "nine days to choose from at first");
  let pages = 1;
  while (await p.locator("#daysOn").isVisible()) {
    await p.click("#daysOn");
    pages++;
  }
  await p.locator("#days label").last().click();
  say(pages === 3, "clients can book up to 30 days ahead", `${pages} pages`);
  say(!(await p.locator("#month, #f5, #other").count()), "no month calendar and no request form");
  const again = (what) => p.evaluate(what).then(() => p.waitForTimeout(200));
  await again(() => { window.kept = { ...api }; api.book = async () => { throw new Error("taken"); }; });
  await p.click("#times label:nth-child(1)");
  await p.click("#pickGo");
  await p.waitForTimeout(300);
  say(await p.evaluate(() => document.getElementById("pick-e").textContent && !document.getElementById("f3").hidden && document.querySelectorAll("#days label").length), "if someone else takes the time first, they choose another");
  await again(() => { api.book = window.kept.book; api.times = async () => ({ days: [] }); api.book = async () => { throw new Error("taken"); }; });
  await p.locator("#days label").first().click();
  await p.click("#times label:nth-child(1)");
  await p.click("#pickGo");
  await p.waitForTimeout(300);
  say(await p.evaluate(() => document.querySelector(".other").checkVisibility() && !document.getElementById("f3").hidden), "with nothing free, LINE is still there");
  await again(() => Object.assign(api, window.kept));
  await p.reload();
  await p.waitForSelector("#days label");
  await p.click("#days label:nth-child(4)");
  await p.click("#times label:nth-child(1)");
  const chosen = await p.locator("#timesOf").innerText();
  await p.click("#pickGo");
  await p.waitForSelector("#f4:not([hidden])");
  say((await p.locator("#doneTitle").innerText()).startsWith(chosen), "the day that was chosen is the day that is booked", chosen);
  await shows("booking confirmed at the end", "#f4 h3");
  await shows("bill button after paying", "#receipt");
  const [bill] = await Promise.all([p.context().waitForEvent("page"), p.click("#receipt")]);
  await bill.waitForLoadState();
  say((await bill.locator("body").innerText()).includes("5,000"), "the bill opens at once with the amount paid", bill.url());

  // The form always works, whatever the browser allows or remembers from before.
  for (const [before, what] of [
    [() => { for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(window, name, { get() { throw new Error("refused"); } }); }, "booking works in a browser that refuses storage"],
    [() => { try { if (!sessionStorage.getItem("seen")) sessionStorage.setItem("booking", JSON.stringify({ step: 3, day: "2026-01-05", time: "10:00" })), sessionStorage.setItem("seen", "1"); } catch {} }, "booking works when an old booking no longer fits"],
  ]) {
    const again = await (await browser.newContext({ viewport: { width, height } })).newPage();
    await again.addInitScript(before);
    await again.goto(at(page));
    await again.locator("#panel").scrollIntoViewIfNeeded();
    await register(again).catch(() => {});
    await again.click("#f2 .btn", { timeout: 3000 }).catch(() => {});
    await again.waitForTimeout(500);
    say((await again.locator("#days label").count()) === 9 && (await again.locator("#days").isVisible()), what);
    await again.close();
  }

  // The coach's own pictures and facts.
  for (const part of [".hero", ".about", ".who", ".start"]) await shows("the coach's picture in " + part, part + " img");
  await shows("five session steps", ".process li:nth-child(5)");
  await shows("all 12 certificates can be opened", ".coach .all summary", "12");
  say((await p.locator(".coach .all li").count()) === 12, "12 certificates are listed");
  say(!(await p.locator("body").innerText()).includes("Kaew"), "her English name is spelled Gaew");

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
