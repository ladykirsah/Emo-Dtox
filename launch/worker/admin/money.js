// What came in and went back, by month, and a file for the accountant.
import { json, MONEY, MONTH, note, Refused } from "../bookings.js";
import { bangkokDay } from "../times.js";
import { write } from "./record.js";

const isMonth = (m) => /^20\d\d-(0[1-9]|1[0-2])$/.test(m ?? "");
const between = (env, first, last) =>
  env.DB.prepare(`SELECT m.*, ${MONTH} AS month, b.first, b.last, b.by_hand FROM (${MONEY}) m LEFT JOIN bookings b ON b.id=m.booking WHERE ${MONTH} BETWEEN ? AND ? ORDER BY at`).bind(first, last);
const kept = (env, first, last) => env.DB.prepare("SELECT month, kind, method, amount, count FROM kept_money WHERE month BETWEEN ? AND ? ORDER BY month, kind, method").bind(first, last);

export async function money(request, env, ctx, me, part, origin, searchParams) {
  if (request.method !== "GET") throw new Refused(405, "method");
  if (!part) {
    const month = searchParams.get("month") ?? bangkokDay(Date.now()).slice(0, 7);
    if (!isMonth(month)) throw new Refused(400, "month");
    const [rows, gone, sums] = await env.DB.batch([
      between(env, month, month),
      kept(env, month, month),
      env.DB.prepare(`SELECT month, SUM(CASE kind WHEN 'in' THEN amount ELSE 0 END) AS received, SUM(CASE kind WHEN 'back' THEN amount ELSE 0 END) AS returned FROM (SELECT ${MONTH} AS month, kind, amount FROM (${MONEY}) UNION ALL SELECT month, kind, amount FROM kept_money) GROUP BY month ORDER BY month DESC LIMIT 36`),
    ]);
    return json({ month, rows: rows.results, kept: gone.results, months: sums.results });
  }
  if (part === "file") {
    const [first, last] = [searchParams.get("from"), searchParams.get("to")];
    if (!isMonth(first) || !isMonth(last) || last < first) throw new Refused(400, "month");
    const [rows, gone] = await env.DB.batch([between(env, first, last), kept(env, first, last)]);
    await write(env, me.email, "money-file", null, `${first} ${last}`);
    ctx.waitUntil(note(env, "มีการดาวน์โหลดไฟล์บัญชี", `${me.email} ดาวน์โหลดรายการเงิน ${first} ถึง ${last} ดูได้ที่ ${origin}/admin/#settings`));
    return new Response(sheet(rows.results, gone.results), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="gentle-aura-${first}-${last}.csv"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  }
  throw new Refused(404, "not-found");
}

// A spreadsheet would run a name that starts with = or +, so those get a mark in front that makes them text.
const cell = (value) => {
  const text = String(value ?? "");
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
const names = { promptpay: "PromptPay", card: "บัตร / Card", transfer: "โอนเงิน / Bank transfer", slip: "สลิป / Slip" };
export function sheet(rows, gone) {
  const day = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
  const baht = (r) => ((r.kind === "in" ? 1 : -1) * r.amount) / 100;
  const kind = { in: "รับเงิน / Received", back: "คืนเงิน / Refund" };
  const lines = [
    ["วันที่ (เวลาไทย) / Date", "รายการ / Item", "เลขที่การจอง / Booking", "ลูกค้า / Client", "ช่องทาง / Method", "จำนวนเงิน (บาท) / Amount (THB)", "สถานะ / State", "เลขอ้างอิง / Reference"],
    ...rows.map((r) => [day(r.at), kind[r.kind], "GA-" + r.booking.slice(0, 8).toUpperCase(), `${r.first ?? ""} ${r.last ?? ""}`.trim(), names[r.method] ?? r.method, baht(r), r.state === "succeeded" ? "เสร็จแล้ว / Done" : "กำลังดำเนินการ / On its way", r.id]),
    ...gone.map((r) => [r.month, kind[r.kind], "", `ลบข้อมูลแล้ว ${r.count} รายการ / ${r.count} erased`, names[r.method] ?? r.method, baht(r), "", ""]),
  ];
  return "\ufeff" + lines.map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
