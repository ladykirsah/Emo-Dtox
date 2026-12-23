// The thread: a tangled line that loosens as visitors move through the page.
// Each one has a looseness from 0 (tangled) to 1 (straight) and springs to it.
const still = matchMedia("(prefers-reduced-motion: reduce)");

class Thread {
  constructor(svg, { tail = 0, fade = 0, start = 0 } = {}) {
    Object.assign(this, { svg, tail, fade, value: start, target: start, speed: 0, running: false });
    this.path = svg.querySelector("path");
    this.path.removeAttribute("pathLength");
    svg.removeAttribute("preserveAspectRatio");
    new ResizeObserver(() => this.draw()).observe(svg);
    this.draw();
  }

  to(target) {
    this.target = target;
    if (still.matches) {
      this.value = target;
      this.draw();
    } else if (!this.running) {
      this.running = true;
      requestAnimationFrame(() => this.tick());
    }
  }

  tick() {
    this.speed = (this.speed + (this.target - this.value) * 0.028) * 0.89;
    this.value += this.speed;
    this.draw();
    this.running = Math.abs(this.speed) > 0.0004 || Math.abs(this.target - this.value) > 0.001;
    if (this.running) requestAnimationFrame(() => this.tick());
  }

  draw() {
    const w = this.svg.clientWidth;
    const h = this.svg.clientHeight;
    if (!w) return;
    this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const loose = 1 - this.value;
    const loops = w / (h * 0.52); // same tightness at every width
    const count = 280;
    const pts = [];
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      // fade 0: tangled in the middle. fade 1: tangled at the start, straight at the end.
      const shape = this.fade ? (1 - u) ** 2 : Math.sin(Math.PI * u) ** 0.8;
      const r = h * 0.4 * loose * shape;
      const a = u * loops * 2 * Math.PI + 2.4 + this.value * 2;
      const x0 = this.fade ? h * 0.4 * loose : 0;
      pts.push([
        x0 + u * (w - x0) + r * 1.15 * Math.cos(a) * (1 + 0.25 * Math.sin(a * 0.41)),
        h / 2 + r * Math.sin(a) * (1 + 0.22 * Math.cos(a * 0.63)),
      ]);
    }
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < count; i++) {
      const [x, y] = pts[i];
      const [nx, ny] = pts[i + 1];
      d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
    }
    this.path.setAttribute("d", d + `L${w + this.tail} ${h / 2}`);
  }
}

// Short pieces of thread that fly out when a booking is finished.
function celebrate(from) {
  if (still.matches) return;
  const box = from.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "burst";
  layer.style.left = box.left + box.width / 2 + "px";
  layer.style.top = box.top + box.height / 2 + "px";
  document.body.append(layer);
  const colours = ["#853e9d", "#d65298", "#eed2f9", "#f3b6d3"];
  const flights = Array.from({ length: 44 }, (_, i) => {
    const bit = document.createElement("i");
    bit.style.background = colours[i % 4];
    bit.style.width = 6 + Math.random() * 20 + "px";
    layer.append(bit);
    const x = (Math.random() - 0.5) * Math.min(box.width * 1.3, innerWidth * 0.95);
    const up = -70 - Math.random() * 190;
    const spin = Math.random() * 540 - 270;
    return bit.animate(
      [
        { transform: "translate(0,0) rotate(0) scale(.2)", opacity: 1 },
        { transform: `translate(${x * 0.8}px,${up}px) rotate(${spin}deg) scale(1)`, opacity: 1, offset: 0.35, easing: "ease-in" },
        { transform: `translate(${x}px,${up + 330}px) rotate(${spin * 2}deg) scale(1)`, opacity: 0 },
      ],
      { duration: 1700 + Math.random() * 900, easing: "cubic-bezier(.1,.8,.3,1)", fill: "both" },
    ).finished;
  });
  Promise.allSettled(flights).then(() => layer.remove());
}
