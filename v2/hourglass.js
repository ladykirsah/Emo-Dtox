// Five layers of coloured sand. Releasing one lets it run through the neck and settle as gold.
class Hourglass {
  constructor(root, colours) {
    this.root = root;
    this.colours = colours;
    this.keys = Object.keys(colours);
    this.left = Object.fromEntries(this.keys.map((k) => [k, 1]));
    this.queue = [];
    this.stream = root.querySelector("#stream");
    this.mound = root.querySelector("#mound");
    const sand = root.querySelector("#sand");
    this.layers = Object.fromEntries(
      this.keys.map((k) => {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", 60);
        rect.setAttribute("width", 180);
        rect.style.fill = colours[k];
        sand.append(rect);
        return [k, rect];
      }),
    );

    // Volume of the upper bulb from the neck up, so equal amounts of sand look equal.
    this.table = [[0, 0]];
    let volume = 0;
    let last = 230;
    for (let i = 1; i <= 200; i++) {
      const t = 1 - i / 200;
      const mix = (a, b, c, d) => a * (1 - t) ** 3 + 3 * b * t * (1 - t) ** 2 + 3 * c * t * t * (1 - t) + d * t ** 3;
      const half = mix(220, 220, 160, 156) - 150;
      const y = mix(48, 150, 190, 230);
      volume += half * half * (last - y);
      last = y;
      this.table.push([230 - y, volume]);
    }
    this.full = this.table.find(([height]) => height > 140)[1];
    this.draw();
  }

  // Height above the neck that holds this share of the sand.
  height(share) {
    const want = share * this.full;
    const i = this.table.findIndex(([, v]) => v >= want);
    if (i < 1) return 0;
    const [h0, v0] = this.table[i - 1];
    const [h1, v1] = this.table[i];
    return h0 + ((h1 - h0) * (want - v0)) / (v1 - v0);
  }

  release(key) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.left[key] = 0;
      return this.draw();
    }
    this.queue.push(key);
    if (this.queue.length === 1) {
      this.last = performance.now();
      requestAnimationFrame((now) => this.tick(now));
    }
  }

  tick(now) {
    const key = this.queue[0];
    if (!key) return;
    const pace = this.queue.length > 1 ? 700 : 1700; // hurry if more are waiting
    this.left[key] = Math.max(0, this.left[key] - Math.min(now - this.last, 50) / pace);
    this.last = now;
    if (!this.left[key]) this.queue.shift();
    this.draw(now);
    if (this.queue.length) requestAnimationFrame((next) => this.tick(next));
  }

  draw(now = 0) {
    let share = 0;
    let from = 0;
    for (const k of [...this.keys].reverse()) {
      share += this.left[k] / this.keys.length;
      const to = share ? this.height(share) : 0;
      this.layers[k].setAttribute("y", 230 - to);
      this.layers[k].setAttribute("height", Math.max(0, to - from + (from ? 0.6 : 0)));
      from = to;
    }
    // The lower bulb is the upper one turned over: fill it from the wide end.
    const fallen = 1 - share;
    const total = this.table.at(-1)[1];
    const i = this.table.findIndex(([, v]) => v >= total - fallen * this.full);
    const top = 230 + this.table[i < 0 ? 200 : i][0];
    const peak = Math.min(26, (412 - top) * 0.9);
    this.mound.setAttribute("d", fallen > 0.001 ? `M60 420V${top + peak * 0.4}Q120 ${top + peak * 0.3} 150 ${top - peak}Q180 ${top + peak * 0.3} 240 ${top + peak * 0.4}V420Z` : "");
    const key = this.queue[0];
    this.stream.style.opacity = key ? 1 : 0;
    if (key) {
      this.stream.style.stroke = this.colours[key];
      this.stream.style.strokeDashoffset = -now / 3;
      this.stream.setAttribute("d", `M150 224V${top}`);
    }
  }

  reset() {
    this.queue = [];
    for (const k of this.keys) this.left[k] = 1;
    this.draw();
  }
}
