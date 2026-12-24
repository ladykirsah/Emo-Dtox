// Talks to the booking server. Every call either returns data or throws an Error whose message is a short code.
const api = {
  async call(method, path, body, key) {
    const file = body instanceof Blob;
    let reply;
    try {
      reply = await fetch("/api/" + path, {
        method,
        headers: { ...(key && { "X-Booking-Key": key }), ...(body && !file && { "Content-Type": "application/json" }) },
        body: file ? body : body && JSON.stringify(body),
      });
    } catch {
      throw new Error("offline");
    }
    const data = await reply.json().catch(() => ({}));
    if (!reply.ok) throw new Error(data.error || "server");
    return data;
  },
  times: (own) => api.call("GET", "times" + (own ? "?booking=" + own.id : ""), undefined, own?.key),
  ask: (own, wish) => api.call("POST", "asks", { ...wish, ...(own && { booking: own.id }) }, own?.key),
  register: (details) => api.call("POST", "bookings", details),
  update: ({ id, key }, details) => api.call("PUT", "bookings/" + id, details, key),
  slip: ({ id, key }, file) => api.call("PUT", `bookings/${id}/slip`, file, key),
  pay: ({ id, key }, plan) => api.call("POST", `bookings/${id}/pay`, { plan }, key),
  payment: ({ id, key }) => api.call("GET", `bookings/${id}/pay`, undefined, key),
  bill: (id, bill) => api.call("GET", "bills/" + id, undefined, bill),
  payRest: (id, bill) => api.call("POST", `bills/${id}/pay`, undefined, bill),
  book: ({ id, key }, day, time) => api.call("POST", `bookings/${id}/time`, { day, time }, key),
};
