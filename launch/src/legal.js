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
  const place = both(session.place, "สถานที่ หรือช่องทางออนไลน์", "where we meet, or how to join online");

  return {
    privacy: {
      th: {
        title: "นโยบายความเป็นส่วนตัว",
        intro: "หน้านี้บอกว่า Gentle Aura เก็บข้อมูลอะไร ใช้ทำอะไร เก็บนานแค่ไหน และคุณขออะไรจากเราได้บ้าง ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562",
        parts: [
          ["ใครดูแลข้อมูลของคุณ", ["ธนิตา ปิติวรรณ (โค้ชแก้ว) ในนาม Gentle Aura เป็นผู้ควบคุมข้อมูลส่วนบุคคล", `ติดต่อ: ${at.th}`, `ที่อยู่: ${address.th}`]],
          ["ข้อมูลที่เราเก็บ", ["ชื่อ นามสกุล เบอร์โทรศัพท์ และอีเมล", "ข้อความที่คุณเลือกเขียนถึงเรา", pay("ยอดเงิน วิธีชำระ เลขอ้างอิงและลิงก์ใบเสร็จจาก Stripe เราไม่เห็นและไม่เก็บเลขบัตรหรือเลขบัญชีของคุณ", "รูปสลิปโอนเงิน ซึ่งอาจมีชื่อและเลขบัญชีบางส่วนของคุณ"), "วันและเวลาที่จอง และเวลาที่คุณให้ความยินยอม", "ข้อมูลทางเทคนิค เช่น หมายเลข IP ซึ่งระบบใช้ป้องกันการส่งข้อมูลซ้ำจำนวนมาก"]],
          ["ข้อมูลสุขภาพ", ["เราไม่ขอข้อมูลสุขภาพหรืออาการผ่านเว็บไซต์ กรุณาอย่าเขียนลงในช่องข้อความ หากคุณเขียนมา คุณขอให้เราลบได้ทันที"]],
          ["เราใช้ข้อมูลทำอะไร", ["จัดการการจอง ตรวจสอบการชำระเงิน และติดต่อเรื่องนัด ซึ่งจำเป็นต่อการให้บริการที่คุณขอ", "ป้องกันการใช้งานเว็บไซต์ในทางที่ผิด ซึ่งเป็นประโยชน์โดยชอบด้วยกฎหมายของเรา", "เราไม่ใช้ข้อมูลเพื่อโฆษณา และไม่ขายข้อมูลให้ใคร"]],
          ["ใครช่วยเราเก็บข้อมูล", [pay("Cloudflare เก็บข้อมูลการจอง", "Cloudflare เก็บข้อมูลการจองและรูปสลิป"), ...pay(["Stripe รับชำระเงิน ส่งใบเสร็จ และคืนเงิน เราส่งอีเมลและเลขที่การจองของคุณให้ Stripe ส่วนข้อมูลบัตรหรือบัญชี คุณให้กับ Stripe โดยตรง"], []), "Google Calendar เก็บวันเวลานัดและชื่อต้นของคุณ ในปฏิทินส่วนตัวของโค้ช", "ผู้ให้บริการเหล่านี้อาจเก็บข้อมูลไว้นอกประเทศไทย"]],
          ["เก็บนานแค่ไหน", [`ถ้ายังไม่ชำระเงิน เราลบข้อมูลหลัง ${keep.unfinishedDays} วัน`, `ถ้าชำระเงินแล้ว เราลบข้อมูล${pay("", "และสลิป")}หลังวันนัด ${keep.finishedDays} วัน เว้นแต่กฎหมายกำหนดให้เก็บนานกว่านั้น`]],
          ["สิทธิของคุณ", ["ขอดูหรือขอสำเนา ขอแก้ไข ขอลบ ขอระงับหรือคัดค้านการใช้ และขอโอนย้ายข้อมูล", "ถอนความยินยอมได้ทุกเมื่อ โดยไม่กระทบสิ่งที่ทำไปก่อนหน้านั้น", `ติดต่อเราที่ ${at.th}`, "ร้องเรียนต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.) ได้"]],
          ["คุกกี้", ["หน้าเว็บไม่ใช้คุกกี้เพื่อโฆษณาหรือติดตาม ระหว่างจอง เบราว์เซอร์จะจำขั้นตอนไว้ในแท็บนั้นเท่านั้น และลืมเมื่อปิดแท็บ"]],
        ],
      },
      en: {
        title: "Privacy policy",
        intro: "This page says what Gentle Aura keeps about you, what it is used for, how long it stays and what you can ask of us, under Thailand's Personal Data Protection Act B.E. 2562 (2019).",
        parts: [
          ["Who looks after your data", ["Thanita Pitiwan (Kaew), trading as Gentle Aura, is the data controller.", `Contact: ${at.en}`, `Address: ${address.en}`]],
          ["What we keep", ["Your first and last name, phone number and email", "Any message you choose to write", pay("The amount, payment method, reference number and receipt link from Stripe. We never see or keep your card or bank account number.", "Your payment slip, which may show your name and part of an account number"), "The day and time you book, and when you gave consent", "Technical data such as your IP address, used to stop repeated automated requests"]],
          ["Health information", ["We do not ask for health information or symptoms on this website. Please leave them out of the message box. If you do send any, you can ask us to erase it at once."]],
          ["What we use it for", ["Arranging your booking, checking payment and contacting you about it, which we need in order to give you the service you asked for", "Preventing misuse of the website, which is our legitimate interest", "We do not use your data for advertising and never sell it."]],
          ["Who helps us keep it", [pay("Cloudflare stores bookings.", "Cloudflare stores bookings and payment slips."), ...pay(["Stripe takes payments, sends receipts and returns refunds. We give Stripe your email and booking number. You give your card or bank details to Stripe directly."], []), "Google Calendar holds the time of your session and your first name, in the coach's private calendar.", "These companies may store data outside Thailand."]],
          ["How long we keep it", [`If you do not pay, your details are erased after ${keep.unfinishedDays} days.`, `If you pay, your details${pay("", " and slip")} are erased ${keep.finishedDays} days after the session, unless the law requires longer.`]],
          ["Your rights", ["You can ask to see, copy, correct, erase, restrict, object to or move your data.", "You can withdraw consent at any time. This does not affect what was done before.", `Contact us: ${at.en}`, "You can also complain to Thailand's Personal Data Protection Committee (PDPC)."]],
          ["Cookies", ["These pages use no advertising or tracking cookies. While you book, your browser remembers your step in that tab only, and forgets it when you close the tab."]],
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
          ["การยืนยันนัด", [pay("เรากันเวลาที่คุณเลือกไว้ 30 นาทีระหว่างชำระเงิน นัดจะสมบูรณ์เมื่อชำระเงินสำเร็จ", "เรากันเวลาที่คุณเลือกไว้ 30 นาทีระหว่างชำระเงิน เมื่อส่งสลิปแล้วเวลานั้นเป็นของคุณ นัดจะสมบูรณ์เมื่อโค้ชตรวจการชำระเงินและยืนยันกับคุณทางโทรศัพท์หรืออีเมล"), "ถ้าเงินเข้าหลังจากนั้นและเวลานั้นมีคนจองไปแล้ว คุณเลือกเวลาใหม่ได้โดยไม่ต้องจ่ายเพิ่ม"]],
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
          ["The service", ["A private one-to-one coaching session of about 3 hours with Kaew", `Place: ${place.en}`]],
          ["Not treatment", ["Coaching is not psychotherapy or medical treatment and does not replace a doctor or psychiatrist.", "We do not guarantee results. Everyone's experience is different.", "If you are being treated or taking medication, ask your doctor before booking and do not stop medication on your own.", "If you are thinking of harming yourself in Thailand, call the Mental Health Hotline on 1323, any time."]],
          ["Price and payment", [`${baht} THB per person, per session`, pay("Pay by PromptPay or card on Stripe's payment page.", "Pay by PromptPay QR code, then send your slip on this website."), ...(deposit ? [`You can pay in full, or pay a ${deposit.now} THB deposit first and the other ${deposit.later} THB at least ${deposit.hours} hours before the session, through your private link.`, "[[To be confirmed: what happens if the rest is not paid in time]]"] : [])]],
          ["Confirmation", [pay("We hold the time you choose for 30 minutes while you pay. The booking is final once your payment has gone through.", "We hold the time you choose for 30 minutes while you pay. Once you send your slip, the time is yours. The booking is final once the coach has checked your payment and confirmed by phone or email."), "If your payment arrives later than that and someone else has taken the time, you can choose another at no extra cost."]],
          ["Changes and cancellations", [changes.en]],
          ["Asking for a refund", [`The coach decides each refund request case by case. To ask, contact ${at.en} and give your booking number.`, "This does not take away any rights you have under consumer protection law.", "[[A Thai lawyer still has to check the wording on deposits and refunds]]", ...pay(["Refunds go through Stripe, back the way you paid. If you paid by PromptPay, Stripe first emails you to ask for your bank account."], [])]],
          ["During the session", ["You choose how much to share, and can pause or stop at any time."]],
          ["Contact", [at.en]],
        ],
      },
    },
  };
}
