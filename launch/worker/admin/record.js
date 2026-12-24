// Writes down who did what. Never put a client's name or words in `detail`.
export const write = (env, who, what, booking = null, detail = null) =>
  env.DB.prepare("INSERT INTO activity (at, who, what, booking, detail) VALUES (?,?,?,?,?)").bind(new Date().toISOString(), who, what, booking, detail === null || typeof detail === "string" ? detail : JSON.stringify(detail)).run();

export const latest = async (env) =>
  (await env.DB.prepare("SELECT a.id, a.at, a.who, a.what, a.detail, a.booking, b.first, b.last FROM activity a LEFT JOIN bookings b ON b.id=a.booking ORDER BY a.id DESC LIMIT 200").all()).results;
