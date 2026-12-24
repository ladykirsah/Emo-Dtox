# Drop the coach's files here

Put each file in this folder with the name below, then run `npm run build`. The build makes every size a phone or computer needs.

| Name | What it is | Kinds |
| --- | --- | --- |
| hero, door, bouquet, window | the four scene pictures | jpg, png, webp |
| coach | a real photo of the coach | jpg, png, webp |
| anger, sadness, fear, guilt, hurt | the five flowers, no background | png, webp |
| share | the picture shown when the link is shared, 1200 x 630 | jpg, png |
| qr | the PromptPay QR code, only when `payment` is `slip` | png |
| hero, door, window | short silent films, optional | mp4, mov |
| coach | the coach's hello, with sound, optional | mp4, mov |
| certificate-1, certificate-2, ... | one straight photo of each certificate, any shape | jpg, png |
| review-1, review-2, review-3 | client messages, only after each client has agreed | jpg, png |

## Adding a certificate
Save its photo here as the next `certificate-` number, then add a line to `coach.certificates` in `site.json`:

`{ "title": "Exact title on the certificate", "by": "Who issued it", "year": 2026, "picture": "certificate-2" }`

Add `"short"` only for the few that should also appear in the short list beside the portrait.

These files stay out of the public repository. Keep a copy in Google Drive.
Pictures in `media/mock/` stand in until the real ones arrive. A live build never uses them.
