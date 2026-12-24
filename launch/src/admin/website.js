// Changes to the public site. The first four parts are one draft: nothing shows until it is put on the website.
{
  const { el, t, call, tell, sheet, field, tick, p, act, button, top, baht } = desk;
  let web; // what the server knows
  let form; // the draft
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const parts = { price: ["ราคา", "Price"], contact: ["ช่องทางติดต่อ", "Contacts"], faq: ["คำถามที่พบบ่อย", "Questions"], certificates: ["ใบรับรอง", "Certificates"], reviews: ["รีวิว", "Reviews"], versions: ["เวอร์ชันก่อนหน้า", "Earlier versions"] };
  const money = (n) => baht(n * 100);

  // A draft survives a reload or a trip to another page. It holds only words meant for the public.
  const box = { get: () => { try { return JSON.parse(sessionStorage.getItem("siteDraft")); } catch {} }, set: (v) => { try { v ? sessionStorage.setItem("siteDraft", JSON.stringify(v)) : sessionStorage.removeItem("siteDraft"); } catch {} } };
  let base; // the version the draft was started from
  const changed = () => !same(form, web.form);
  const keep = () => {
    box.set(changed() ? { base, form } : null);
    bar();
  };
  async function load() {
    web = await call("GET", "site");
    const old = box.get();
    [form, base] = old && !same(old.form, web.form) ? [old.form, old.base] : [structuredClone(web.form), web.version];
  }

  // ---- What is different, in words ----
  const count = (n, th, en) => t(`${n} ${th}`, `${n} ${en}${n > 1 ? "s" : ""}`);
  function differences(from, to) {
    const list = [];
    const say = (what, a, b) => a !== b && list.push(`${what}: ${t("จาก", "from")} ${a || t("(ว่าง)", "(empty)")} ${t("เป็น", "to")} ${b || t("(ว่าง)", "(empty)")}`);
    say(t("ราคา", "Price"), money(from.price), money(to.price));
    const deposit = (f) => (f.deposit.on ? money(f.deposit.amount) : t("ไม่มี", "none"));
    if (web.stripe) say(t("มัดจำ", "Deposit"), deposit(from), deposit(to));
    for (const [key, label] of [["phone", t("เบอร์โทร", "Phone")], ["email", t("อีเมล", "Email")], ["line", "LINE"], ["facebook", "Facebook"], ["instagram", "Instagram"]]) say(label, from.contact[key] ?? "", to.contact[key] ?? "");
    say(t("ที่อยู่ (ไทย)", "Address (Thai)"), from.contact.address?.th ?? "", to.contact.address?.th ?? "");
    say(t("ที่อยู่ (อังกฤษ)", "Address (English)"), from.contact.address?.en ?? "", to.contact.address?.en ?? "");
    // Lists: what is new, gone or changed, and otherwise a new order.
    const lists = (label, a, b, key, title) => {
      const [was, is] = [new Map(a.map((x) => [key(x), x])), new Map(b.map((x) => [key(x), x]))];
      const added = b.filter((x) => !was.has(key(x)));
      const gone = a.filter((x) => !is.has(key(x)));
      const edited = b.filter((x) => was.has(key(x)) && !same(was.get(key(x)), x));
      for (const [these, word] of [[added, t("เพิ่ม", "added")], [gone, t("เอาออก", "removed")], [edited, t("แก้ไข", "changed")]]) for (const x of these) list.push(`${label} ${word}: ${title(x)}`);
      if (!added.length && !gone.length && !same(a.map(key), b.map(key))) list.push(t(`${label}: เปลี่ยนลำดับ`, `${label}: new order`));
    };
    lists(t("คำถาม", "Question"), from.faq, to.faq, (f) => f.q.th, (f) => f.q[desk.lang]);
    lists(t("ใบรับรอง", "Certificate"), from.certificates, to.certificates, (c) => c.title || c.short, (c) => c.title || c.short);
    return list;
  }
  const words = (list) => el("ul", { className: "changes" }, list.map((x) => el("li", { textContent: x })));

  // ---- Putting the draft on the website ----
  const status = el("div", { className: "draft-bar", role: "status" });
  function bar() {
    const on = changed();
    status.hidden = !on;
    if (!on) return;
    const older = base !== web.version;
    status.replaceChildren(
      el("span", { textContent: older ? t("มีคนเพิ่งแก้เว็บหลังจากที่คุณเริ่มแก้ ทิ้งแล้วเริ่มใหม่จากเวอร์ชันล่าสุด", "Someone else changed the site after you started. Discard this and start from the newest version.") : t("แก้ไว้แล้ว แต่ยังไม่ขึ้นเว็บ", "Changed, but not on the website yet") }),
      button(t("ทิ้งการแก้ไข", "Discard"), "quiet", () =>
        sheet({ title: t("ทิ้งการแก้ไขไหม", "Discard your changes?"), body: [words(differences(web.form, form))], act: t("ทิ้ง", "Discard"), close: t("แก้ต่อ", "Keep editing"), danger: true, go: async () => {
          box.set(null);
          await desk.show(true);
        } })),
      ...(older ? [] : [button(t("ตรวจแล้วขึ้นเว็บ", "Check and publish"), "btn small", publish)]),
    );
  }
  const publish = () => {
    const list = differences(web.form, form);
    const priced = form.price !== web.form.price || !same(form.deposit, web.form.deposit);
    sheet({
      title: t("ขึ้นเว็บเลยไหม", "Put this on the website?"),
      body: [words(list), priced && p(t("การจองที่มีอยู่แล้วใช้ราคาเดิม ราคาใหม่ใช้กับคนที่ลงทะเบียนหลังจากนี้", "Existing bookings keep their price. The new one is for people who register from now on.")), p(t("ทุกคนเห็นทันที ถ้าเปลี่ยนใจ นำเวอร์ชันเดิมกลับมาได้", "Everyone sees it at once. If you change your mind, you can bring the earlier version back."), "small")],
      act: t("ขึ้นเว็บ", "Publish"),
      go: async () => {
        await call("PUT", "site", { base, form });
        box.set(null);
        await desk.after(t("ขึ้นเว็บแล้ว", "It is on the website."));
      },
    });
  };

  // ---- Parts ----
  const typed = (value, set, props = {}) => {
    const node = el("input", { type: "text", autocomplete: "off", value: value ?? "", maxLength: 300, ...props });
    node.oninput = () => {
      set(node.value.trim());
      keep();
    };
    return node;
  };
  function pricePart() {
    const number = (value, set) => typed(value, (v) => set(v === "" ? 0 : Number(v)), { type: "number", inputMode: "numeric", min: 100, step: 1 });
    const rest = p("");
    const amount = field(t("มัดจำ (บาท)", "Deposit (THB)"), number(form.deposit.amount, (n) => ((form.deposit.amount = n), work())));
    const on = el("input", { type: "checkbox", checked: form.deposit.on });
    const work = () => {
      amount.hidden = !form.deposit.on;
      rest.textContent = !form.deposit.on ? t("ลูกค้าต้องจ่ายเต็มจำนวนตอนจอง", "Clients pay the full price when they book.") : form.deposit.amount < form.price ? t(`ลูกค้าจ่าย ${money(form.deposit.amount)} ตอนจอง แล้วจ่ายอีก ${money(form.price - form.deposit.amount)} ก่อนนัด ${web.hours} ชั่วโมง`, `Clients pay ${money(form.deposit.amount)} when they book and the other ${money(form.price - form.deposit.amount)} ${web.hours} hours before the session.`) : t("มัดจำต้องน้อยกว่าราคาเต็ม", "The deposit has to be less than the full price.");
    };
    on.onchange = () => {
      form.deposit.on = on.checked;
      work();
      keep();
    };
    work();
    return [
      field(t("ราคาต่อเซสชัน (บาท)", "Price of a session (THB)"), number(form.price, (n) => ((form.price = n), work())), t("เปลี่ยนให้ทุกที่ในเว็บ เงื่อนไขการจอง และหน้าจ่ายเงิน", "Changes everywhere on the site, in the booking terms and on the payment page.")),
      ...(web.stripe ? [tick(t("ให้ลูกค้าเลือกจ่ายมัดจำก่อนได้", "Let clients pay a deposit first"), on), amount, rest] : []),
    ];
  }
  function contactPart() {
    const c = form.contact;
    const one = (key, label, hint, props) => field(label, typed(c[key], (v) => (c[key] = v || null), props), hint);
    const place = (lang) => typed(c.address?.[lang], (v) => {
      const next = { th: c.address?.th ?? "", en: c.address?.en ?? "", [lang]: v };
      c.address = next.th || next.en ? next : null;
    });
    return [
      one("line", "LINE ID", t("จำเป็น ลูกค้าที่ไม่แน่ใจเรื่องเวลาจะทักมาทางนี้", "Needed. Clients who are not sure about a time write to you here."), { placeholder: "@gentleaura" }),
      one("phone", t("เบอร์โทร", "Phone"), t("ขึ้นบนเว็บให้ทุกคนเห็น ว่างไว้ก็ได้", "Everyone can see it on the site. Leave it empty if you like."), { type: "tel" }),
      one("email", t("อีเมล", "Email"), "", { type: "email" }),
      one("facebook", "Facebook", "", { placeholder: "facebook.com/..." }),
      one("instagram", "Instagram", "", { placeholder: "instagram.com/..." }),
      field(t("ที่อยู่ภาษาไทย", "Address in Thai"), place("th"), t("จำเป็นสำหรับนโยบายความเป็นส่วนตัว และขึ้นบนเว็บด้วย ถ้าไม่อยากให้เห็นที่อยู่บ้าน ใช้ที่อยู่ติดต่ออื่น", "The privacy policy needs one, and it shows on the site. If this would be your home, use another contact address.")),
      field(t("ที่อยู่ภาษาอังกฤษ", "Address in English"), place("en")),
    ];
  }
  // Questions and certificates are lists. A row only opens; moving and removing are inside.
  const rows = (list, title, edit, more) => el("ul", { className: "rows" }, list.map((x, i) => el("li", {}, more?.(x), el("div", {}, el("b", { textContent: title(x) })), Object.assign(act(t("แก้ไข", "Edit"), "quiet", () => edit(x, i)), { ariaLabel: t("แก้ไข ", "Edit ") + title(x) }))));
  const place = (list, i) => {
    const done = (text) => {
      keep();
      desk.$("sheet").close();
      desk.draw();
      tell(text);
    };
    const step = (n) => act(n < 0 ? t("เลื่อนขึ้น", "Move up") : t("เลื่อนลง", "Move down"), "quiet", () => {
      [list[i], list[i + n]] = [list[i + n], list[i]];
      done(t("เลื่อนแล้ว", "Moved."));
    });
    return el("div", { className: "acts" }, i > 0 && step(-1), i < list.length - 1 && step(1), act(t("เอาออก", "Remove"), "quiet", () => {
      list.splice(i, 1);
      done(t("เอาออกแล้ว ยังไม่ขึ้นเว็บจนกว่าจะกดขึ้นเว็บ", "Removed. The website changes when you publish."));
    }));
  };
  function editQuestion(f, i) {
    const now = f ?? { q: { th: "", en: "" }, a: { th: "", en: "" } };
    const line = (value) => el("input", { type: "text", value, maxLength: 200 });
    const long = (value) => el("textarea", { rows: 5, value, maxLength: 1500 });
    const [qTh, aTh, qEn, aEn] = [line(now.q.th), long(now.a.th), line(now.q.en), long(now.a.en)];
    sheet({
      title: f ? t("แก้คำถาม", "Edit question") : t("เพิ่มคำถาม", "Add a question"),
      body: [
        field(t("คำถาม (ไทย)", "Question (Thai)"), qTh),
        field(t("คำตอบ (ไทย)", "Answer (Thai)"), aTh, t("พิมพ์ {price} ตรงที่อยากให้ขึ้นราคาปัจจุบัน", "Type {price} where the current price should go.")),
        field(t("คำถาม (อังกฤษ)", "Question (English)"), qEn),
        field(t("คำตอบ (อังกฤษ)", "Answer (English)"), aEn),
        p(t("อย่าสัญญาผลลัพธ์ และอย่าบอกว่ารักษาโรคหรือแทนแพทย์ได้", "Never promise results, or say that a session treats an illness or replaces a doctor."), "small"),
        f && place(form.faq, i),
      ],
      act: t("ตกลง", "Done"),
      go: async () => {
        const next = { q: { th: qTh.value.trim(), en: qEn.value.trim() }, a: { th: aTh.value.trim(), en: aEn.value.trim() } };
        if (![next.q.th, next.q.en, next.a.th, next.a.en].every(Boolean)) throw new Error("faq");
        f ? (form.faq[i] = next) : form.faq.push(next);
        keep();
        desk.draw();
      },
    });
  }
  const faqPart = () => [rows(form.faq, (f) => f.q[desk.lang], editQuestion), act(t("เพิ่มคำถาม", "Add a question"), "btn small", () => editQuestion())];

  // Every picture is made smaller here first, which also takes out the place and time a phone writes into it.
  async function shrink(file, wide = 1600, tall = 3200) {
    const picture = await createImageBitmap(file).catch(() => {
      throw new Error("picture-type");
    });
    const scale = Math.min(1, wide / picture.width, tall / picture.height);
    const canvas = el("canvas", { width: Math.round(picture.width * scale), height: Math.round(picture.height * scale) });
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    return new Promise((done, no) => canvas.toBlob((blob) => (blob ? done(blob) : no(new Error("picture-type"))), "image/jpeg", 0.88));
  }
  const src = (name) => web.withSite[name] ?? globalThis.demoPicture?.(name) ?? "/admin/api/site/pictures/" + name;
  const known = (name) => name && (Object.hasOwn(web.withSite, name) || /^[\w-]{36}$/.test(name));
  const thumb = (name) => (known(name) ? el("img", { className: "thumb", src: src(name), alt: "" }) : el("span", { className: "thumb", textContent: t("ไม่มีรูป", "No picture") }));
  const chooseFile = () => el("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });

  function editCertificate(c, i) {
    const now = c ?? {};
    const line = (value, props) => el("input", { type: "text", value: value ?? "", maxLength: 120, ...props });
    const [title, by, year, short, file] = [line(now.title), line(now.by), line(now.year, { type: "number", inputMode: "numeric", min: 1950, max: 2100 }), line(now.short), chooseFile()];
    sheet({
      title: c ? t("แก้ใบรับรอง", "Edit certificate") : t("เพิ่มใบรับรอง", "Add a certificate"),
      body: [
        field(t("ชื่อบนใบ", "Title on the certificate"), title, t("พิมพ์ให้ตรงกับในใบ", "Exactly as it is written there.")),
        field(t("ผู้ออกใบ", "Given by"), by),
        field(t("ปี ค.ศ.", "Year"), year),
        field(t("ชื่อสั้น ขึ้นข้างรูปโค้ช (ว่างไว้ก็ได้)", "Short name beside your portrait (optional)"), short),
        now.picture && thumb(now.picture),
        field(now.picture ? t("เปลี่ยนรูป", "Change the picture") : t("รูปใบรับรอง", "Picture of the certificate"), file, t("ถ้ายังไม่มีรูป เว็บจะขึ้นว่ารอใบรับรอง", "Without a picture, the site says the certificate is still to come.")),
        c && place(form.certificates, i),
      ],
      act: t("ตกลง", "Done"),
      go: async () => {
        const next = { short: short.value.trim(), title: title.value.trim(), by: by.value.trim(), year: year.value ? Number(year.value) : null, picture: now.picture ?? null };
        if (!next.title && !next.short) throw new Error("certificates");
        if ((file.files[0] || next.picture) && !(next.title && next.by && next.year)) throw new Error("certificates");
        if (file.files[0]) next.picture = (await call("POST", "site/pictures/certificate", await shrink(file.files[0]))).id;
        const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== "" && v !== null));
        c ? (form.certificates[i] = clean) : form.certificates.push(clean);
        keep();
        desk.draw();
      },
    });
  }
  const certificatesPart = () => [rows(form.certificates, (c) => c.title || c.short, editCertificate, (c) => thumb(c.picture)), act(t("เพิ่มใบรับรอง", "Add a certificate"), "btn small", () => editCertificate())];

  // ---- Reviews change at once, because a client who takes back permission should not have to wait ----
  const hows = () => [["line", t("ข้อความ LINE", "LINE message")], ["email", t("อีเมล", "Email")], ["paper", t("เอกสารหรือลายเซ็น", "Paper or a signature")]];
  function addReview() {
    const file = chooseFile();
    sheet({
      title: t("เพิ่มรีวิว", "Add a review"),
      body: [field(t("ภาพหน้าจอข้อความ", "Screenshot of the message"), file), p(t("ปิดชื่อ รูปโปรไฟล์ และสิ่งที่บอกได้ว่าเป็นใครในรูปก่อนเพิ่ม", "Before adding it, cover the name, profile picture and anything that shows who it is.")), p(t("รูปจะยังไม่ขึ้นเว็บ จนกว่าจะบันทึกว่าลูกค้าอนุญาต", "It stays off the website until you save the client's permission."), "small")],
      act: t("เพิ่ม", "Add"),
      go: async () => {
        if (!file.files[0]) throw new Error("picture-type");
        await call("POST", "site/pictures/review", await shrink(file.files[0], 1200, 3600));
        await desk.after(t("เพิ่มแล้ว ยังไม่ขึ้นเว็บ", "Added. Not on the website yet."));
      },
    });
  }
  function permission(r) {
    const day = el("input", { type: "date", max: desk.today(), value: r.allowed_at ?? "" });
    const how = desk.pick(hows(), r.allowed_how ?? "line");
    sheet({
      title: t("ลูกค้าอนุญาตแล้ว", "The client has agreed"),
      body: [p(t("ลูกค้าต้องเห็นรูปนี้ และตกลงให้แสดงบนเว็บให้ทุกคนเห็น", "The client has to have seen this picture and agreed to it being on the website for everyone.")), field(t("วันที่อนุญาต", "Day they agreed"), day), field(t("อนุญาตทาง", "How they agreed"), how, t("เก็บข้อความหรือเอกสารนั้นไว้เป็นหลักฐาน", "Keep that message or paper as proof."))],
      act: t("บันทึกและแสดงบนเว็บ", "Save and show on the website"),
      go: async () => {
        if (!day.value) throw new Error("permission");
        await call("POST", "site/reviews/" + r.id, { allowed: day.value, how: how.value, shown: true });
        await desk.after(t("รีวิวขึ้นเว็บแล้ว", "The review is on the website."));
      },
    });
  }
  const eraseReview = (r) => sheet({ title: t("ลบรีวิวนี้ถาวรไหม", "Erase this review for good?"), body: [p(t("รูปและบันทึกการอนุญาตจะหายไป และออกจากเว็บทันที", "The picture and the saved permission go, and it leaves the website at once."))], act: t("ลบถาวร", "Erase for good"), close: t("ไม่ลบ", "Keep it"), danger: true, go: async () => {
    await call("DELETE", "site/reviews/" + r.id);
    await desk.after(t("ลบแล้ว", "Erased."));
  } });
  const day = (iso) => new Date(iso).toLocaleDateString(desk.lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "long", year: "numeric" });
  const reviewsPart = () => [
    p(t("รีวิวขึ้นหรือออกจากเว็บทันที ไม่ต้องกดขึ้นเว็บ", "Reviews go on and off the website at once, without publishing.")),
    web.reviews.length
      ? el("ul", { className: "rows" }, web.reviews.map((r) => el("li", {}, el("img", { className: "thumb tall", src: src(r.id), alt: t("ภาพรีวิว", "The review") }), el("div", {}, el("b", { textContent: r.shown ? t("อยู่บนเว็บ", "On the website") : r.allowed_at ? t("ซ่อนอยู่", "Hidden") : t("รอลูกค้าอนุญาต", "Waiting for permission") }), el("small", { textContent: r.allowed_at ? t("อนุญาตเมื่อ ", "Agreed on ") + `${day(r.allowed_at)} (${hows().find(([k]) => k === r.allowed_how)?.[1] ?? ""})` : t("ยังแสดงไม่ได้", "It cannot show yet") })), el("span", { className: "acts" },
          !r.allowed_at && act(t("ลูกค้าอนุญาตแล้ว", "The client has agreed"), "btn small", () => permission(r)),
          r.allowed_at && act(r.shown ? t("เอาออกจากเว็บ", "Take off the website") : t("แสดงบนเว็บ", "Show on the website"), "quiet", async () => {
            await call("POST", "site/reviews/" + r.id, { shown: !r.shown });
            await desk.after(r.shown ? t("ออกจากเว็บแล้ว", "It is off the website.") : t("ขึ้นเว็บแล้ว", "It is on the website."));
          }),
          act(t("ลบ", "Erase"), "quiet", () => eraseReview(r))))))
      : p(t("ยังไม่มีรีวิว", "No reviews yet.")),
    act(t("เพิ่มรีวิว", "Add a review"), "btn small", addReview),
  ];

  // ---- Earlier versions ----
  function versionsPart() {
    const all = [...web.versions, { id: 0, form: web.start }];
    const back = (v) => {
      const list = differences(web.form, v.form);
      sheet({
        title: t("นำเวอร์ชันนี้กลับมาไหม", "Bring this version back?"),
        body: [list.length ? words(list) : p(t("เหมือนกับที่อยู่บนเว็บตอนนี้", "It is the same as what is on the website now.")), changed() && p(t("การแก้ไขที่ยังไม่ขึ้นเว็บจะหายไป", "Changes you have not published will be lost."), "tbc"), p(t("เวอร์ชันตอนนี้ยังเก็บไว้ในรายการ รีวิวไม่เปลี่ยน", "Today's version stays in the list. Reviews do not change."), "small")],
        act: t("นำกลับมา", "Bring it back"),
        go: async () => {
          await call("POST", "site/restore", { base: web.version, id: v.id });
          box.set(null);
          await desk.after(t("เวอร์ชันนั้นกลับมาบนเว็บแล้ว", "That version is on the website again."));
        },
      });
    };
    return [
      p(t("ทุกครั้งที่ขึ้นเว็บ ระบบเก็บไว้หนึ่งเวอร์ชัน", "Every time you publish, one version is kept.")),
      el("ul", { className: "rows" }, all.map((v, i) => {
        const changes = v.id ? differences((all[i + 1] ?? all.at(-1)).form, v.form) : [];
        const title = v.id ? desk.clock(Date.parse(v.at)) + (v.who ? ", " + v.who : "") : t("ข้อความเริ่มต้นของเว็บ", "The site as it started");
        const about = !v.id ? "" : v.restored !== null ? t("นำเวอร์ชันก่อนหน้ากลับมา", "An earlier version brought back") : changes.slice(0, 2).join(" / ") + (changes.length > 2 ? t(` และอีก ${changes.length - 2} อย่าง`, ` and ${count(changes.length - 2, "", "more change")}`) : "");
        const now = v.id === web.version;
        return el("li", {}, el("div", {}, el("b", { textContent: title }), about && el("small", { textContent: about })), now ? el("span", { className: "state confirmed", textContent: t("อยู่บนเว็บตอนนี้", "On the website now") }) : act(t("นำกลับมา", "Bring back"), "quiet", () => back(v)));
      })),
    ];
  }

  // The first page says how each part stands now. Each part then has a page of its own.
  function websitePage() {
    const c = form.contact;
    const given = [["LINE", c.line], [t("โทร", "phone"), c.phone], [t("อีเมล", "email"), c.email], ["Facebook", c.facebook], ["Instagram", c.instagram], [t("ที่อยู่", "address"), c.address]].filter(([, v]) => v).map(([label]) => label);
    const on = web.reviews.filter((r) => r.shown).length;
    const waiting = web.reviews.filter((r) => !r.allowed_at).length;
    const now = {
      price: money(form.price) + (web.stripe && form.deposit.on ? t(`, มัดจำ ${money(form.deposit.amount)}`, `, deposit ${money(form.deposit.amount)}`) : ""),
      contact: given.join(", ") || t("ยังไม่ได้ใส่", "None yet"),
      faq: count(form.faq.length, "ข้อ", "question"),
      certificates: count(form.certificates.length, "ใบ", "certificate"),
      reviews: t(`อยู่บนเว็บ ${on}`, `${on} on the website`) + (waiting ? t(`, รอลูกค้าอนุญาต ${waiting}`, `, ${waiting} waiting for permission`) : ""),
    };
    const row = (title, about, href) => el("li", {}, el("div", {}, el("b", { textContent: title }), el("small", { textContent: about })), el("a", { href, textContent: t("เปิด", "Open"), ariaLabel: t("เปิด ", "Open ") + title }));
    bar();
    return [
      top(t("เว็บไซต์", "Website"), el("a", { href: desk.demo ? "../index.html" : "/", target: desk.demo ? "" : "_blank", rel: "noopener", textContent: t("ดูหน้าเว็บ", "See the website") })),
      el("ul", { className: "rows" }, Object.entries(now).map(([key, about]) => row(t(...parts[key]), about, "#site-" + key)), row(t("ผู้เข้าชมเว็บ", "Visitors"), t("คนมาจากไหน และหยุดที่ขั้นไหน", "Where people come from and where they stop"), desk.demo ? "visits.html" : "/admin/visits")),
      web.versions.length > 0 && el("p", {}, el("a", { href: "#site-versions", textContent: t("นำเวอร์ชันก่อนหน้ากลับมา", "Bring back an earlier version") })),
      status,
    ];
  }
  const partPage = (key, draw) => () => {
    bar();
    return [
      el("p", {}, el("a", { href: "#website", textContent: t("กลับไปเว็บไซต์", "Back to website") })),
      top(t(...parts[key])),
      desk.demo && key !== "versions" && p(t("หน้าตัวอย่าง: หน้าเว็บจะไม่เปลี่ยนตาม", "Preview: the sample website does not change."), "tbc"),
      el("section", { className: "edit" }, draw()),
      status,
    ];
  };
  desk.pages.website = { draw: websitePage, load };
  for (const [key, draw] of Object.entries({ price: pricePart, contact: contactPart, faq: faqPart, certificates: certificatesPart, reviews: reviewsPart, versions: versionsPart })) desk.pages["site-" + key] = { draw: partPage(key, draw), load, menu: "website" };
}
