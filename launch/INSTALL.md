# Putting Gentle Aura online

`npm run check` lists what is still missing, in plain words. While `"live"` is false in `site.json`, the site is hidden from search engines and marked as a test.

## 1. Fill in the details
1. Fill in `site.json`: address, contacts, place, changes, follow-up, open days and start times. `daysAhead` is how far ahead clients can book (30 days). Anyone who needs another day messages the coach on LINE, and the coach adds the booking by hand in the back office, up to a year ahead. So fill in `contact.line` before launch.
2. Put the pictures and films in `media/` (see `media/README.md`).
3. Choose the five emotions design: `"emotions"` 1 lanterns, 2 breath, 3 water.

## 2. Cloudflare
Use an account that belongs to the coach or to the site's owner. The free plan is enough to start.
1. Run `npm install`, then `npx wrangler login`.
2. Run `npm run deploy`. The first time, this creates the database, its table and the private storage for slips and for pictures the coach adds. R2 storage must be turned on once in the dashboard and may ask for a card.
3. Add the domain to the account. In `wrangler.jsonc`, fill in `routes`, and set `workers_dev` to false.

## 3. The coach's sign-in for /admin
Until this is done, nobody can open the back office. Cloudflare Access asks who is there. The site then keeps its own sessions behind it, so signing out, "sign out everywhere" and the time limits work.
1. In Cloudflare, open Zero Trust. Under Integrations, then Identity providers, add One-time PIN if it is not there yet.
2. In Access controls, then Access settings, set the global session to 15 minutes. Turn on multi-factor authentication and allow biometrics, security keys and authenticator apps.
3. In Access controls, then Applications, add a self-hosted application for the domain with the path `admin`. Set its session to 12 hours, use only One-time PIN, and require multi-factor authentication at every sign-in.
4. Allow only the email addresses of the coach and the manager, one by one. Never use "everyone" or a whole email domain.
5. Give the App Launcher the same policy, because people set up their face, fingerprint or authenticator there.
6. Copy the team address into `TEAM_DOMAIN` and the application's AUD tag (under Additional settings) into `POLICY_AUD` in `wrangler.jsonc`. Put the coach's email in `OWNERS`. Several owners are separated by commas.
7. After going live, the coach signs in, opens Settings and gives the manager access there. A manager needs both: the Cloudflare policy and the Settings page.
8. The coach sets up a second device on the first day. Then test it: sign in on both, press "Sign out everywhere" on one, and check that the other one is out.
9. Protect the Cloudflare account itself with a strong password and two-factor sign-in. Whoever holds it can reach everything stored here, and can reset a lost second step.

If the multi-factor step is not in the account's plan, use Google as the identity provider in place of One-time PIN, and turn on 2-Step Verification in those Google accounts.

What it does: a session ends after 30 minutes without use and always after 12 hours. The owner can do everything. A manager can do everything except read what clients wrote and give people access. The coach gets an email about a new device, a refund, a download of a client's data and a new person, once email sending (section 5) is set up. The history on the Settings page cannot be changed from the site and is kept for `keep.activityDays`. What a client wrote is erased `keep.messageDays` after the session.

## 4. Google Calendar
Until this is done, clients cannot choose a time. To open without it, set `"googleCalendar"` to false in `site.json`.
1. In Google Cloud, make a project, turn on the Google Calendar API, and create a service account with a JSON key. It needs no roles.
2. In the coach's Google Calendar, open the calendar's settings and share it with the service account's email, with "Make changes to events". A separate calendar for sessions will not show the coach's other appointments as busy, so share the one the coach really uses.
3. Copy the Calendar ID from the same page into `CALENDAR_ID` in `wrangler.jsonc`.
4. Run `npx wrangler secret put GOOGLE_ACCOUNT` and paste the whole JSON key. Then delete the key file. Never put it in the repository or in a chat.

How it works: a booking paid through Stripe appears as confirmed at once. One paid by slip appears as "รอตรวจสลิป" until the coach confirms it at `/admin/`. Anything marked busy closes that time, with the gap from `site.json` on each side. Change or cancel a booking at `/admin/`, not in Google Calendar, because the site does not read changes made to its own events.

## 5. Stripe
Until this is done, clients can register but not pay. The account must be registered in Thailand to offer PromptPay, in the name of whoever receives the money. Start in a Stripe sandbox, which takes no real money.
1. In Stripe, under Settings then Payment methods, turn on PromptPay and cards. Nothing in the code needs to change for this.
2. Under Developers then API keys, create a key with limited permissions: write for Checkout Sessions and Refunds, read for PaymentIntents and Charges, none for the rest. It starts with `rk_`. Do not use the full `sk_` key.
3. Run `npx wrangler secret put STRIPE_KEY` and paste it.
4. Under Webhooks, add a destination for your own account, in the snapshot format, with the address `https://<the site>/api/stripe` and these five events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `refund.created`, `refund.updated`, `refund.failed`. This step is required. Without it, a client who pays and closes the page is not marked as paid, and refunds never show as done.
5. Run `npx wrangler secret put STRIPE_WEBHOOK_SECRET` and paste the signing secret, which starts with `whsec_`.
6. Under Settings, Business, Business details, fill in the public business name, support address, support email and privacy policy address. Receipts must show them, and are not emailed without them.
7. Under Settings, Business, Customer emails, turn on both "Successful payments" and "Refunds", which are separate switches, and set the default language to Thai. Thai accounts must send receipts. Test payments send no emails by themselves; open the payment and choose "Send receipt" to see one.
8. Under Settings, Business, Branding, open "Email receipts". Add `stripe-branding/logo.png` as the logo and `stripe-branding/icon.png` as the icon, with brand colour `#33142a` and accent colour `#dab56f`. The payment page takes its look from the same Branding settings.
9. `"deposit"` in `site.json` lets clients choose to pay part first: `{ "amount": 5000, "balanceHoursBefore": 24 }`. Set it to `null` to take only the full price. The deposit is not offered when the rest would already be due.
10. Two emails can go to clients by themselves: one the day before a session, and one three days before the balance is due and again on its last day. They need `url`, `send_email` and `NOTIFY_FROM` filled in, email sending set up for the domain, and Cloudflare's paid Workers plan. The coach turns each one on or off in Settings. Until then, the coach copies the reminder at `/admin/` and sends it on LINE.

How it works: the client chooses a time and fills in the form, and the site holds that time for 30 minutes or a little more. Stripe's page closes before the hold ends. Once the money arrives the appointment is confirmed and Stripe emails the receipt. If the client does not pay, the time opens again by itself. If money still arrives late, the client gets the same time when it is free, or chooses another without paying again. A client who paid a deposit gets a private link that shows every bill and takes the rest. Nothing is charged by itself, and a booking with money still owed is never cancelled by itself. At `/admin/` the coach sees who owes what, and can move an appointment or return any amount. Refunds are the coach's decision each time. A PromptPay refund waits until the client answers Stripe's email with a bank account; a card refund goes back by itself. Stripe keeps its fee on a refunded payment, and a refund needs enough money in the Stripe balance.

The site refuses a test key when `"live"` is true, and a live key when it is false. Before going live, repeat steps 2 to 5 in the real account.

To take a slip instead of Stripe, set `"payment"` to `"slip"`, fill in `payee` and add the QR picture to `media/`.

## 6. Try it, then go live
1. Run `npm run deploy` and make a test booking with a [Stripe test card](https://docs.stripe.com/testing). Check the calendar and `/admin/`, move it, refund it, then delete it.
2. Have a Thai lawyer check the privacy policy and booking terms, and have the coach read every page.
3. Set `legalApproved`, `textApproved` and `live` to true. The build stops if anything is missing.
4. Run `npm run deploy`, then add the site to Google Search Console and send it `/sitemap.xml`.

## What the coach can change on the website
Price, deposit, contacts, questions, certificates and reviews are changed at `/admin/` under Website, and need no new deploy. `site.json` holds the starting text. Once the coach has published a change, the coach's version is used for all of these except reviews, so later changes to those parts of `site.json` do not show. "Bring back" on the first version returns to `site.json`.

- A new price or deposit is for new bookings. Existing ones keep theirs.
- A review shows only after the day and way the client agreed is saved, and leaves the site at once when it is taken off.
- Every page still shows the starting text if the database cannot be read.

## Later
- A note to the coach for each booking: turn on `send_email` in `wrangler.jsonc`, and fill in `NOTIFY_FROM` and `NOTIFY_TO`.
- `npm test` runs the whole booking on your own computer with a pretend calendar and a pretend Stripe, once for each way to pay.

## Visits and cookies

The site counts visits by itself, only for people who press accept on the cookie question. Nothing needs setting up. The coach opens `/admin/visits` to see where people come from, which parts they read, how far they get in booking, and which campaign link brings bookings. Counts are erased after `keep.visitDays` in `site.json`.

- It never records names, what people type, which emotions they tap or IP addresses, and it is not linked to a booking.
- Someone who changes to no has their earlier visits erased. A browser with Global Privacy Control counts as a no.
- If you change the wording of the question, raise `WORDING` in `src/visits.js`, so that everyone is asked again.
- `"tracking"` in `site.json` can turn on Google Analytics (`"googleAnalytics": "G-..."`) and Meta Pixel (`"metaPixel": "..."`, in quotes). Both are off. When on, each gets its own box in the question, starts only after a yes, and appears in the privacy policy. In Google Analytics, turn off form interactions under enhanced measurement. Meta limits what sites about health and wellness may send, so its results may be poor. Ask a lawyer before turning either on, because a visit to this site can itself say something about a person's feelings.
