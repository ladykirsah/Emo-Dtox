// The cookie question, and counting visits after a yes. Nothing is counted, sent or loaded before that.
{
  const WORDING = 1; // raise this when the question changes, and everyone is asked again
  const $ = (id) => document.getElementById(id);
  const box = $("cookies");
  const { google, meta, days } = box.dataset;
  const asks = ["visits", ...(google ? ["google"] : []), ...(meta ? ["meta"] : [])];
  const home = !!$("start"); // the privacy page has the settings, but is not counted
  const read = (where, key) => {
    try {
      return JSON.parse(globalThis[where].getItem(key));
    } catch {
      return null;
    }
  };
  // Without storage a yes or a no could not be remembered, so nothing is asked or counted.
  const canKeep = () => {
    try {
      return !!localStorage;
    } catch {
      return false;
    }
  };
  const DAY = 864e5;
  const answer = () => {
    const said = read("localStorage", "cookies");
    return said?.wording === WORDING && Date.now() - said.at < 365 * DAY && asks.every((a) => said.asked.includes(a)) ? said : null;
  };
  const send =
    globalThis.demoVisits ??
    ((method, data) => fetch("/api/visits", { method, keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).then((r) => {
      if (!r.ok) throw new Error(r.status);
    }));

  let running = false;
  let step; // where the booking form is now, so that a yes halfway starts from there
  const waiting = new Set();
  let timer;
  let visit;
  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!running || !waiting.size) return;
    const marks = [...waiting];
    waiting.clear();
    send("POST", { ...visit, marks })?.catch(() => {});
  }
  function mark(what) {
    if (what === "booked" || what.startsWith("step:")) step = what;
    if (!running) return;
    waiting.add(what);
    timer ??= setTimeout(flush, 1500);
  }
  document.addEventListener("mark", (e) => mark(e.detail));

  function begin() {
    if (running || !home) return;
    running = true;
    let me = read("localStorage", "visitor");
    if (!me || Date.now() - me.at > days * DAY) localStorage.setItem("visitor", JSON.stringify((me = { id: crypto.randomUUID(), at: Date.now() })));
    // One visit lasts while the tab is open, including the trip to the payment page.
    let now = read("sessionStorage", "visit");
    if (!now || Date.now() - now.at > 2 * 3600e3) now = { id: crypto.randomUUID() };
    sessionStorage.setItem("visit", JSON.stringify({ id: now.id, at: Date.now() }));
    const tags = new URLSearchParams(location.search);
    const agent = navigator.userAgent;
    const app = [["line", /\bLine\//], ["instagram", /Instagram/], ["facebook", /FBAN|FBAV|FB_IAB/], ["tiktok", /musical_ly|BytedanceWebview|TikTok/]].find(([, sign]) => sign.test(agent))?.[0];
    const small = Math.min(screen.width, screen.height);
    visit = {
      wording: WORDING,
      visitor: me.id,
      visit: now.id,
      site: document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : undefined, // the site's name only, not the page
      app: app ?? (tags.has("fbclid") ? "facebook" : tags.has("gclid") ? "search" : undefined),
      from: tags.get("utm_source") ?? undefined,
      medium: tags.get("utm_medium") ?? undefined,
      campaign: tags.get("utm_campaign") ?? undefined,
      device: small < 600 ? "phone" : small < 1100 && navigator.maxTouchPoints ? "tablet" : "computer",
      lang: document.documentElement.lang,
    };
    send("POST", { ...visit, marks: step ? [step] : [] })?.catch(() => {});

    // A section counts as seen after a second in the middle of the screen.
    const stays = new Map();
    const seen = new IntersectionObserver(
      (items) => {
        for (const { target, isIntersecting } of items) {
          clearTimeout(stays.get(target));
          if (isIntersecting)
            stays.set(target, setTimeout(() => {
              mark("see:" + target.dataset.see);
              seen.unobserve(target);
            }, 1000));
        }
      },
      { rootMargin: "-45% 0px" },
    );
    for (const section of document.querySelectorAll("[data-see]")) seen.observe(section);
    document.addEventListener("click", (e) => {
      const href = e.target.closest?.("a")?.getAttribute("href") ?? "";
      const what = href === "#start" ? "register" : href.startsWith("https://line.me") ? "line" : href.startsWith("tel:") ? "phone" : href.startsWith("mailto:") ? "email" : null;
      if (what) mark("click:" + what);
    });
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => document.hidden && flush());
  }

  // Off unless site.json has their numbers. They get the address of the page and nothing about the visitor's answers.
  const load = (src) => document.head.append(Object.assign(document.createElement("script"), { async: true, src }));
  function beginGoogle() {
    if (!home || globalThis.gtag) return;
    globalThis.dataLayer = [];
    globalThis.gtag = function () {
      dataLayer.push(arguments);
    };
    gtag("js", new Date());
    gtag("config", google, { page_location: location.origin + location.pathname + location.search, allow_google_signals: false, allow_ad_personalization_signals: false });
    load("https://www.googletagmanager.com/gtag/js?id=" + google);
  }
  function beginMeta() {
    if (!home || globalThis.fbq) return;
    const fbq = (globalThis.fbq = globalThis._fbq = function () {
      fbq.callMethod ? fbq.callMethod(...arguments) : fbq.queue.push(arguments);
    });
    Object.assign(fbq, { push: fbq, loaded: true, version: "2.0", queue: [] });
    fbq("set", "autoConfig", false, meta); // without this it reads buttons and form fields
    fbq("init", meta);
    fbq("track", "PageView");
    load("https://connect.facebook.net/en_US/fbevents.js");
  }

  let opener;
  function show(from) {
    opener = from;
    const said = answer();
    for (const tick of box.querySelectorAll("[type=checkbox]")) tick.checked = !!said?.yes.includes(tick.value);
    box.hidden = false;
    document.documentElement.style.setProperty("--cookies", box.offsetHeight + "px");
    if (from) box.focus();
  }
  async function choose(yes) {
    const before = answer()?.yes ?? [];
    localStorage.setItem("cookies", JSON.stringify({ wording: WORDING, at: Date.now(), asked: asks, yes }));
    box.hidden = true;
    document.documentElement.style.removeProperty("--cookies");
    opener?.focus();
    if (yes.includes("visits")) begin();
    else {
      running = false;
      waiting.clear();
      const me = read("localStorage", "visitor") ?? read("localStorage", "leaving");
      localStorage.removeItem("visitor");
      sessionStorage.removeItem("visit");
      if (me) await erase(me);
    }
    if (["google", "meta"].some((a) => before.includes(a) && !yes.includes(a))) {
      for (const name of document.cookie.split("; ").map((c) => c.split("=")[0]).filter((n) => /^_(ga|gid|fbp|fbc)/.test(n)))
        for (const domain of ["", ...location.hostname.split(".").map((_, i, all) => "; domain=." + all.slice(i).join("."))]) document.cookie = `${name}=; max-age=0; path=/${domain}`;
      location.reload(); // the only sure way to stop a script that is already loaded
      return;
    }
    if (yes.includes("google")) beginGoogle();
    if (yes.includes("meta")) beginMeta();
  }
  // If the connection is down, the number is kept only so that the next visit can finish erasing.
  async function erase(me) {
    localStorage.setItem("leaving", JSON.stringify(me));
    try {
      await send("DELETE", { visitor: me.id });
      localStorage.removeItem("leaving");
    } catch {}
  }

  // A no in one tab stops the others too.
  addEventListener("storage", ({ key }) => {
    if (key !== "cookies" || answer()?.yes.includes("visits")) return;
    running = false;
    waiting.clear();
    sessionStorage.removeItem("visit");
  });
  $("cookiesNo").onclick = () => choose([]);
  $("cookiesYes").onclick = () => choose(asks);
  if ($("cookiesSome")) $("cookiesSome").onclick = () => choose([...box.querySelectorAll(":checked")].map((t) => t.value));
  $("cookiesAgain").onclick = (e) => show(e.currentTarget);

  const said = answer();
  const leaving = read("localStorage", "leaving");
  if (leaving) erase(leaving);
  if (said) {
    if (said.yes.includes("visits")) begin();
    if (said.yes.includes("google")) beginGoogle();
    if (said.yes.includes("meta")) beginMeta();
  } else if (home && canKeep() && !navigator.globalPrivacyControl) show(); // a browser set to refuse tracking has already answered
}
