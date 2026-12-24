# Putting Gentle Aura online

`npm run check` lists what is still missing, in plain words. While `"live"` is false in `site.json`, the site is hidden from search engines and marked as a test.

## 1. Fill in the details
1. Fill in `site.json`: address, contacts, account name behind the QR, place, changes, follow-up, open days and start times.
2. Put the pictures and films in `media/` (see `media/README.md`).
3. Choose the five emotions design: `"emotions"` 1 lanterns, 2 breath, 3 water.

## 2. Cloudflare
Use an account that belongs to the coach or to the site's owner. The free plan is enough to start.
1. Run `npm install`, then `npx wrangler login`.
2. Run `npm run deploy`. The first time, this creates the database, its table and the private slip storage. R2 storage must be turned on once in the dashboard and may ask for a card.
3. Add the domain to the account. In `wrangler.jsonc`, fill in `routes`, and set `workers_dev` to false.

## 3. The coach's sign-in for /admin
Until this is done, nobody can open the booking list.
1. In Cloudflare, open Zero Trust, then Access controls, then Applications. Add a self-hosted application for the domain with the path `admin`.
2. Allow only the coach's email address, with a one-time code by email.
3. Copy the team address into `TEAM_DOMAIN` and the application's AUD tag (under Additional settings) into `POLICY_AUD` in `wrangler.jsonc`.

## 4. Google Calendar
Until this is done, clients cannot choose a time. To open without it, set `"googleCalendar"` to false in `site.json`.
1. In Google Cloud, make a project, turn on the Google Calendar API, and create a service account with a JSON key. It needs no roles.
2. In the coach's Google Calendar, open the calendar's settings and share it with the service account's email, with "Make changes to events". A separate calendar for sessions will not show the coach's other appointments as busy, so share the one the coach really uses.
3. Copy the Calendar ID from the same page into `CALENDAR_ID` in `wrangler.jsonc`.
4. Run `npx wrangler secret put GOOGLE_ACCOUNT` and paste the whole JSON key. Then delete the key file. Never put it in the repository or in a chat.

How it works: a booking appears as "รอตรวจสลิป" until the coach confirms it at `/admin/`. Anything marked busy closes that time, with the gap from `site.json` on each side. Change or cancel a booking at `/admin/`, not in Google Calendar, because the site does not read changes made to its own events.

## 5. Try it, then go live
1. Run `npm run deploy` and make a test booking. Check the calendar and `/admin/`, then delete the booking.
2. Have a Thai lawyer check the privacy policy and booking terms, and have the coach read every page.
3. Set `legalApproved`, `textApproved` and `live` to true. The build stops if anything is missing.
4. Run `npm run deploy`, then add the site to Google Search Console and send it `/sitemap.xml`.

## Later
- A note to the coach for each booking: turn on `send_email` in `wrangler.jsonc`, and fill in `NOTIFY_FROM` and `NOTIFY_TO`.
- Card or automatic PromptPay payment: Stripe can replace the slip step.
- `npm test` runs the whole booking on your own computer with a pretend calendar.
