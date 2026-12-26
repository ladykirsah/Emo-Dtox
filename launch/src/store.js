// What this tab remembers, and what this browser remembers later. Some browsers refuse storage, and then it is
// kept only while the page is open.
const [store, later] = ["sessionStorage", "localStorage"].map((name) => {
  try {
    window[name].getItem("booking");
    return window[name];
  } catch {
    const kept = new Map();
    return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  }
});
