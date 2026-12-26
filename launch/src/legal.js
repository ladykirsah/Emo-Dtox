// Draft privacy policy and booking terms, in both languages. [[...]] marks what is not decided yet.
// A Thai lawyer should read both before "legalApproved" is set in site.json.
export function legal(site) {
  const { contact, session, keep, price } = site;
  const byStripe = site.payment === "stripe";
  const pay = (stripe, slip) => (byStripe ? stripe : slip);
  const reach = [contact.email, contact.phone, contact.line && "LINE " + contact.line].filter(Boolean).join(", ");
  const baht = price.toLocaleString("en-US");
  const both = (value, th, en) => ({ th: value?.th ?? `[[รอยืนยัน: ${th}]]`, en: value?.en ?? `[[To be confirmed: ${en}]]` });
  const at = reach ? { th: reach, en: reach } : both(null, "ช่องทางติดต่อ", "contact details");
  const address = both(contact.address && (contact.address.th ? contact.address : { th: contact.address, en: contact.address }), "ที่อยู่ติดต่อ", "contact address");
  const changes = both(session.changes, "กติกาเลื่อนนัด ยกเลิก และมาสาย", "rules for rescheduling, cancelling and arriving late");
  const deposit = byStripe && site.deposit && { now: site.deposit.amount.toLocaleString("en-US"), later: (price - site.deposit.amount).toLocaleString("en-US"), hours: site.deposit.balanceHoursBefore };
  const { googleAnalytics: ga, metaPixel: meta } = site.tracking ?? {};
  const place = both(session.place, "สถานที่ หรือช่องทางออนไลน์", "where we meet, or how to join online");

  return {
    privacy: {
      th: {
        title: "นโยบายความเป็นส่วนตัว",
        intro: "หน้านี้บอกว่า Gentle Aura เก็บข้อมูลอะไร ใช้ทำอะไร เก็บนานแค่ไหน และคุณขออะไรจากเราได้บ้าง ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562",
        parts: [
          ["ใครดูแลข้อมูลของคุณ", ["ธนิตา ปิติวรรณ (โค้ชแก้ว) ในนาม Gentle Aura เป็นผู้ควบคุมข้อมูลส่วนบุคคล", `ติดต่อ: ${at.th}`, `ที่อยู่: ${address.th}`]],
          ["ข้อมูลที่เราเก็บ", ["ชื่อ นามสกุล เบอร์โทรศัพท์ และอีเมล", "ข้อความที่คุณเลือกเขียนถึงเรา มีเพียงโค้ชที่เปิดอ่านได้", "บันทึกสั้น ๆ เรื่องการเดินทางหรือความสะดวกของคุณ ถ้ามี เช่น ที่จอดรถ เราไม่จดสิ่งที่คุยกันในเซสชัน", "ถ้าคุณอนุญาตให้แสดงข้อความของคุณเป็นรีวิว: รูปข้อความนั้น วันที่คุณอนุญาต และช่องทางที่คุณอนุญาต", pay("ยอดเงิน วิธีชำระ เลขอ้างอิงและลิงก์ใบเสร็จจาก Stripe เราไม่เห็นและไม่เก็บเลขบัตรหรือเลขบัญชีของคุณ", "รูปสลิปโอนเงิน ซึ่งอาจมีชื่อและเลขบัญชีบางส่วนของคุณ"), "วันและเวลาที่จอง และเวลาที่คุณให้ความยินยอม", "ถ้าคุณยินยอมให้นับการเข้าชม: วันที่เข้ามา มาจากเว็บหรือลิงก์ไหน อ่านส่วนไหน ไปถึงขั้นไหนของการจอง ชนิดของอุปกรณ์ และภาษา", "ข้อมูลทางเทคนิค เช่น หมายเลข IP ซึ่งระบบใช้ป้องกันการส่งข้อมูลซ้ำจำนวนมาก"]],
          ["ข้อมูลสุขภาพ", ["เราไม่ขอข้อมูลสุขภาพหรืออาการผ่านเว็บไซต์ กรุณาอย่าเขียนลงในช่องข้อความ หากคุณเขียนมา คุณขอให้เราลบได้ทันที"]],
          ["เราใช้ข้อมูลทำอะไร", ["จัดการการจอง ตรวจสอบการชำระเงิน และติดต่อเรื่องนัด ซึ่งจำเป็นต่อการให้บริการที่คุณขอ", "ส่งอีเมลเตือนก่อนวันนัดหนึ่งวัน เมื่อใกล้ถึงกำหนดชำระส่วนที่เหลือ และเมื่อชำระแล้วแต่ยังไม่ได้เลือกวันนัด", "แสดงข้อความของคุณเป็นรีวิวบนเว็บ เฉพาะเมื่อคุณอนุญาต", "ป้องกันการใช้งานเว็บไซต์ในทางที่ผิด ซึ่งเป็นประโยชน์โดยชอบด้วยกฎหมายของเรา", "นับการเข้าชมเพื่อทำเว็บให้ดีขึ้น เฉพาะเมื่อคุณยินยอม", meta ? "วัดผลโฆษณาบน Facebook และ Instagram เฉพาะเมื่อคุณยินยอม เราไม่ขายข้อมูลให้ใคร" : "เราไม่ใช้ข้อมูลเพื่อโฆษณา และไม่ขายข้อมูลให้ใคร"]],
          ["ใครช่วยเราเก็บข้อมูล", [pay("Cloudflare เก็บข้อมูลการจอง รูปรีวิว และการนับการเข้าชม และส่งอีเมลเตือน", "Cloudflare เก็บข้อมูลการจอง รูปสลิป รูปรีวิว และการนับการเข้าชม และส่งอีเมลเตือน"), ...(ga ? ["Google Analytics นับการเข้าชม เฉพาะเมื่อคุณยินยอมข้อนี้"] : []), ...(meta ? ["Meta วัดผลโฆษณา เฉพาะเมื่อคุณยินยอมข้อนี้"] : []), ...pay(["Stripe รับชำระเงิน ส่งใบเสร็จ และคืนเงิน เราส่งอีเมลและเลขที่การจองของคุณให้ Stripe ส่วนข้อมูลบัตรหรือบัญชี คุณให้กับ Stripe โดยตรง"], []), "Google Calendar เก็บวันเวลานัดและชื่อต้นของคุณ ในปฏิทินส่วนตัวของโค้ช", "ผู้ให้บริการเหล่านี้อาจเก็บข้อมูลไว้นอกประเทศไทย"]],
          ["เก็บนานแค่ไหน", [`ถ้ายังไม่ชำระเงิน เราลบข้อมูลหลัง ${keep.unfinishedDays} วัน`, `ถ้าชำระเงินแล้ว เราลบข้อมูล${pay("", "และสลิป")}หลังวันนัด ${keep.finishedDays} วัน เว้นแต่กฎหมายกำหนดให้เก็บนานกว่านั้น`, `ข้อความที่คุณเขียนถึงเรา เราลบหลังวันนัด ${keep.messageDays} วัน`, "บันทึกสั้น ๆ เรื่องความสะดวก เราลบพร้อมการจองครั้งสุดท้ายของคุณ", "หลังลบข้อมูลการจอง เราเก็บเพียงยอดเงินรวมรายเดือน ซึ่งไม่มีชื่อและโยงกลับถึงคุณไม่ได้", "ข้อความรีวิว เราเก็บจนกว่าคุณจะขอให้เอาออก เมื่อขอแล้วเราเอาออกจากเว็บและลบรูป", `บันทึกว่าใครในทีมเปิดหรือแก้ไขข้อมูลการจอง เก็บ ${keep.activityDays} วัน เพื่อดูแลความปลอดภัยของข้อมูล`, `ข้อมูลการเข้าชม เราลบหลัง ${keep.visitDays} วัน หรือทันทีที่คุณเปลี่ยนเป็นไม่ยินยอม`]],
          ["สิทธิของคุณ", ["ขอดูหรือขอสำเนา ขอแก้ไข ขอลบ ขอระงับหรือคัดค้านการใช้ และขอโอนย้ายข้อมูล", "ถอนความยินยอมได้ทุกเมื่อ โดยไม่กระทบสิ่งที่ทำไปก่อนหน้านั้น", `ติดต่อเราที่ ${at.th}`, "ร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.) ได้"]],
          ["คุกกี้", [
            "เราเก็บข้อมูลเล็ก ๆ ไว้ในเบราว์เซอร์ของคุณ ซึ่งทำหน้าที่เหมือนคุกกี้",
            "จำเป็น ไม่ต้องขอความยินยอม: ขั้นตอนการจองของคุณ ลืมเมื่อปิดแท็บ เลขที่การจองของคุณตั้งแต่ไปหน้าชำระเงินจนเลือกวันนัด เพื่อให้กลับมาเลือกวันได้ และคำตอบเรื่องคุกกี้ เก็บ 1 ปีแล้วถามใหม่",
            `นับการเข้าชม เฉพาะเมื่อคุณยินยอม: เลขสุ่มหนึ่งชุดเพื่อไม่ให้นับคุณซ้ำ เก็บ ${keep.visitDays} วัน และเลขของการเข้าชมครั้งนั้น ลืมเมื่อปิดแท็บ`,
            "เราไม่บันทึกสิ่งที่คุณพิมพ์ อารมณ์ที่คุณแตะ หรือหมายเลข IP ในการนับ และไม่โยงการนับกับชื่อหรือการจองของคุณ",
            ...(ga ? ["Google Analytics เฉพาะเมื่อคุณยินยอมข้อนี้: คุกกี้ _ga ของ Google เก็บได้ถึง 2 ปี"] : []),
            ...(meta ? ["Meta Pixel เฉพาะเมื่อคุณยินยอมข้อนี้: คุกกี้ _fbp ของ Meta เก็บได้ถึง 90 วัน"] : []),
            "ไม่ยินยอมก็ใช้เว็บและจองได้เหมือนเดิมทุกอย่าง เปลี่ยนใจได้ทุกเมื่อที่ปุ่ม ตั้งค่าคุกกี้ ท้ายหน้า ถ้าเปลี่ยนเป็นไม่ยินยอม เราลบการนับที่ผ่านมาของเบราว์เซอร์นี้ด้วย",
          ]],
        ],
      },
      en: {
        title: "Privacy policy",
        intro: "This page says what Gentle Aura keeps about you, what it is used for, how long it stays and what you can ask of us, under Thailand's Personal Data Protection Act B.E. 2562 (2019).",
        parts: [
          ["Who looks after your data", ["Thanita Pitiwan (Gaew), trading as Gentle Aura, is the data controller.", `Contact: ${at.en}`, `Address: ${address.en}`]],
          ["What we keep", ["Your first and last name, phone number and email", "Any message you choose to write. Only the coach can open it", "A short practical note about your visit, if there is one, such as parking. We do not write down what is said in a session", "If you allow a message of yours to be shown as a review: the picture of it, the day you agreed and how you told us", pay("The amount, payment method, reference number and receipt link from Stripe. We never see or keep your card or bank account number.", "Your payment slip, which may show your name and part of an account number"), "The day and time you book, and when you gave consent", "If you agree to be counted: the day of your visit, the site or link you came from, which parts you read, how far you got in booking, the kind of device, and the language", "Technical data such as your IP address, used to stop repeated automated requests"]],
          ["Health information", ["We do not ask for health information or symptoms on this website. Please leave them out of the message box. If you do send any, you can ask us to erase it at once."]],
          ["What we use it for", ["Arranging your booking, checking payment and contacting you about it, which we need in order to give you the service you asked for", "Emailing you the day before your session, when a balance is nearly due, and when you have paid but not chosen a date", "Showing your message as a review on this website, only if you allow it", "Preventing misuse of the website, which is our legitimate interest", "Counting visits to improve the website, only if you agree", meta ? "Measuring ads on Facebook and Instagram, only if you agree. We never sell your data." : "We do not use your data for advertising and never sell it."]],
          ["Who helps us keep it", [pay("Cloudflare stores bookings, review pictures and visit counts, and sends our reminder emails.", "Cloudflare stores bookings, payment slips, review pictures and visit counts, and sends our reminder emails."), ...(ga ? ["Google Analytics counts visits, only if you agree to it."] : []), ...(meta ? ["Meta measures ads, only if you agree to it."] : []), ...pay(["Stripe takes payments, sends receipts and returns refunds. We give Stripe your email and booking number. You give your card or bank details to Stripe directly."], []), "Google Calendar holds the time of your session and your first name, in the coach's private calendar.", "These companies may store data outside Thailand."]],
          ["How long we keep it", [`If you do not pay, your details are erased after ${keep.unfinishedDays} days.`, `If you pay, your details${pay("", " and slip")} are erased ${keep.finishedDays} days after the session, unless the law requires longer.`, `The message you write is erased ${keep.messageDays} days after the session.`, "A practical note is erased together with your last booking.", "After a booking is erased we keep only monthly totals of money, with no names and no way back to you.", "A review stays until you ask us to take it down. We then remove it from the website and erase the picture.", `A record of who on our team opened or changed a booking is kept for ${keep.activityDays} days, to keep your data safe.`, `Visit counts are erased after ${keep.visitDays} days, or as soon as you change your choice to no.`]],
          ["Your rights", ["You can ask to see, copy, correct, erase, restrict, object to or move your data.", "You can withdraw consent at any time. This does not affect what was done before.", `Contact us: ${at.en}`, "You can also complain to Thailand's Personal Data Protection Committee (PDPC)."]],
          ["Cookies", [
            "We keep small pieces of data in your browser, which work like cookies.",
            "Needed, so we do not ask: your step in the booking, forgotten when you close the tab; your booking number, from the payment page until you choose a date, so that you can come back to choose it; and your answer about cookies, kept for 1 year before we ask again.",
            `Counting visits, only if you agree: a random number so that you are not counted twice, kept for ${keep.visitDays} days, and a number for that visit, forgotten when you close the tab.`,
            "The count never records what you type, which emotions you tap or your IP address, and is not linked to your name or booking.",
            ...(ga ? ["Google Analytics, only if you agree to it: Google's _ga cookies, kept for up to 2 years."] : []),
            ...(meta ? ["Meta Pixel, only if you agree to it: Meta's _fbp cookie, kept for up to 90 days."] : []),
            "If you decline, the site and booking work exactly the same. You can change your mind at any time with Cookie settings at the foot of the page. If you change to no, we also erase what this browser was counted for before.",
          ]],
        ],
      },
    },
    terms: {
      th: {
        title: "เงื่อนไขการจองและยกเลิก",
        intro: "กรุณาอ่านก่อนชำระเงิน เมื่อจองแล้ว ถือว่าคุณยอมรับเงื่อนไขนี้",
        parts: [
          ["บริการ", ["เซสชันโค้ชส่วนตัว 1:1 ประมาณ 3 ชั่วโมง กับโค้ชแก้ว", `สถานที่: ${place.th}`]],
          ["ไม่ใช่การรักษา", ["การโค้ชไม่ใช่จิตบำบัดหรือการรักษาโรค และไม่ทดแทนแพทย์หรือจิตแพทย์", "เราไม่รับประกันผล ความรู้สึกและผลของแต่ละคนไม่เหมือนกัน", "หากกำลังรักษาหรือทานยาอยู่ กรุณาปรึกษาแพทย์ก่อนจอง และอย่าหยุดยาเอง", "หากคิดทำร้ายตัวเอง โทรสายด่วนสุขภาพจิต 1323 ได้ตลอด 24 ชั่วโมง"]],
          ["ราคาและการชำระเงิน", [`${baht} บาทต่อคน ต่อเซสชัน`, pay("ชำระด้วยพร้อมเพย์หรือบัตร ผ่านหน้าชำระเงินของ Stripe", "ชำระผ่าน QR พร้อมเพย์ แล้วส่งรูปสลิปบนเว็บไซต์"), ...(deposit ? [`เลือกจ่ายเต็มจำนวน หรือจ่ายมัดจำ ${deposit.now} บาทก่อน แล้วจ่ายอีก ${deposit.later} บาท ก่อนเวลานัดอย่างน้อย ${deposit.hours} ชั่วโมง ผ่านลิงก์ส่วนตัวของคุณ`, "[[รอยืนยัน: จะทำอย่างไรถ้าไม่ได้จ่ายส่วนที่เหลือตามกำหนด]]"] : [])]],
          ["การยืนยันนัด", [pay("คุณเลือกวันนัดหลังจากชำระเงิน นัดจะสมบูรณ์เมื่อคุณเลือกวันและเวลาแล้ว", "คุณเลือกวันนัดหลังจากส่งสลิป นัดจะสมบูรณ์เมื่อโค้ชตรวจการชำระเงินและยืนยันกับคุณทางโทรศัพท์หรืออีเมล"), "ถ้ายังไม่พร้อมเลือกวัน หรือไม่มีวันที่สะดวก ติดต่อโค้ชเพื่อนัดวันได้"]],
          ["เลื่อนและยกเลิกนัด", [changes.th]],
          ["การขอคืนเงิน", [`โค้ชพิจารณาคำขอคืนเงินเป็นรายกรณี ขอได้โดยติดต่อ ${at.th} พร้อมแจ้งเลขที่การจอง`, "เงื่อนไขนี้ไม่ตัดสิทธิที่คุณมีตามกฎหมายคุ้มครองผู้บริโภค", "[[รอนักกฎหมายไทยตรวจถ้อยคำเรื่องมัดจำและการคืนเงิน]]", ...pay(["เงินคืนทำผ่าน Stripe กลับไปทางเดิมที่คุณจ่าย ถ้าจ่ายด้วยพร้อมเพย์ Stripe จะส่งอีเมลขอบัญชีธนาคารของคุณก่อนโอนคืน"], [])]],
          ["ระหว่างเซสชัน", ["คุณเลือกได้ว่าจะเล่ามากแค่ไหน หยุดพักหรือหยุดเซสชันได้ทุกเมื่อ"]],
          ["ติดต่อ", [at.th]],
        ],
      },
      en: {
        title: "Booking and cancellation terms",
        intro: "Please read this before you pay. By booking, you accept these terms.",
        parts: [
          ["The service", ["A private one-to-one coaching session of about 3 hours with Gaew", `Place: ${place.en}`]],
          ["Not treatment", ["Coaching is not psychotherapy or medical treatment and does not replace a doctor or psychiatrist.", "We do not guarantee results. Everyone's experience is different.", "If you are being treated or taking medication, ask your doctor before booking and do not stop medication on your own.", "If you are thinking of harming yourself in Thailand, call the Mental Health Hotline on 1323, any time."]],
          ["Price and payment", [`${baht} THB per person, per session`, pay("Pay by PromptPay or card on Stripe's payment page.", "Pay by PromptPay QR code, then send your slip on this website."), ...(deposit ? [`You can pay in full, or pay a ${deposit.now} THB deposit first and the other ${deposit.later} THB at least ${deposit.hours} hours before the session, through your private link.`, "[[To be confirmed: what happens if the rest is not paid in time]]"] : [])]],
          ["Confirmation", [pay("You choose your date after you have paid. The booking is final once you have chosen a day and time.", "You choose your date after you have sent your slip. The booking is final once the coach has checked your payment and confirmed by phone or email."), "If you are not ready to choose, or no date suits you, contact the coach to set one."]],
          ["Changes and cancellations", [changes.en]],
          ["Asking for a refund", [`The coach decides each refund request case by case. To ask, contact ${at.en} and give your booking number.`, "This does not take away any rights you have under consumer protection law.", "[[A Thai lawyer still has to check the wording on deposits and refunds]]", ...pay(["Refunds go through Stripe, back the way you paid. If you paid by PromptPay, Stripe first emails you to ask for your bank account."], [])]],
          ["During the session", ["You choose how much to share, and can pause or stop at any time."]],
          ["Contact", [at.en]],
        ],
      },
    },
  };
}
