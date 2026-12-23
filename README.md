# Emo-Dtox

Landing page for a one-to-one emotional detox coaching session. Thai first, with an English switch. "Emo-Dtox" is a working name.

There are three designs to compare: version 1 (lavender, in the root), version 2 (plum, cream and gold, in `v2/`) and version 3 (both joined, in `v3/`). Each folder works on its own.

Plain HTML, CSS and JavaScript with no build step. Open `index.html` in a browser, or serve the folder from any static host.

- `config.js`: coach name, price, account name, contact details, open days and times
- `index.html`: all copy. Thai is the element text, English is in `data-en` beside it
- `motion.js`: the tangled line and the finish when a booking is made
- `images/README.md`: the pictures the page needs, with prompts and sizes

## Before launch

- Connect registration, payment slip and booking to a backend. Nothing is saved or sent today, and the page says so in two notices (`.draft` in `index.html`). Remove those once it is connected.
- Check chosen times against the coach's real calendar. Every listed time shows as free today.
- Replace the marked sample text for the coach and the reviews with real content.
- Publish a privacy notice for the details the form collects.
- Choose the final brand name.
- In version 2, confirm the coach's certificates and replace the three sample reviews.

Fonts: Prompt and Jost, both under the SIL Open Font License (`fonts/`).

## Version 3

`v3/` joins the first two: a tangled thread on a pale lavender page is pulled straight, and the page parts along it to reveal the plum and gold one. Settings are in `v3/config.js`, and the thread is in `v3/thread.js`.

Before launch, remove `<meta name="robots" content="noindex">` and the `claude:search` tag from `v3/index.html`, and add the canonical address, sitemap and structured data once there is a domain.

The final brand name is Gentle Aura, used in `v3/`. Versions 1 and 2 keep the working name Emo-Dtox.
