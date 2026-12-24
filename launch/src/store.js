// What this tab remembers. Some browsers refuse storage, and then it is kept only while the page is open.
const store = (() => {
  try {
    sessionStorage.getItem("booking");
    return sessionStorage;
  } catch {
    const kept = new Map();
    return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  }
})();
