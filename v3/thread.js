// A tangled line that springs towards straight. Looseness runs from 0 (tangled) to 1 (straight).
const still = matchMedia("(prefers-reduced-motion: reduce)");

function curve(points) {
  let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
  }
  const [x, y] = points.at(-1);
  return d + `L${x.toFixed(1)} ${y.toFixed(1)}`;
}

// Points of a tangle along a line of this length. Both ends always sit on the line.
function tangle(length, reach, loops, looseness, drift = 0) {
  const loose = 1 - looseness;
  const count = Math.max(120, Math.round(loops * 34));
  return Array.from({ length: count + 1 }, (_, i) => {
    const u = i / count;
    const r = reach * loose * Math.sin(Math.PI * u) ** 1.1;
    const a = u * loops * 2 * Math.PI + looseness * 2;
    return [
      u * length + r * 1.1 * (Math.cos(a) * (1 + 0.3 * Math.sin(a * 0.41 + drift)) + 0.35 * Math.sin(a * 0.29)),
      r * Math.sin(a) * (1 + 0.28 * Math.cos(a * 0.63 + drift)),
    ];
  });
}

class Thread {
  constructor(svg, { loops, tall = () => false } = {}) {
    Object.assign(this, { svg, loops, tall, value: 0, target: 0, speed: 0, running: false });
    this.path = svg.querySelector("path");
    new ResizeObserver(() => this.draw()).observe(svg);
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
    this.running = Math.abs(this.speed) > 0.0004 || Math.abs(this.target - this.value) > 0.001;
    if (!this.running) this.value = this.target;
    this.draw();
    if (this.running) requestAnimationFrame(() => this.tick());
  }

  draw() {
    const w = this.svg.clientWidth;
    const h = this.svg.clientHeight;
    if (!w) return;
    const tall = this.tall();
    const [length, across] = tall ? [h, w] : [w, h];
    const points = tangle(length, across * 0.34, this.loops || length / (across * 0.5), this.value);
    this.svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    this.path.setAttribute("d", curve(points.map(([along, off]) => (tall ? [across / 2 + off, along] : [along, across / 2 + off]))));
  }
}

// The opening. The thread is pulled straight, then the pale page parts along it.
class Opening {
  constructor({ frame, stage, veil, up, down, pull, onOpen }) {
    Object.assign(this, { frame, stage, veil, up, down, pull, onOpen });
    [this.skyUp, this.skyDown, this.lipUp, this.lipDown, this.yarn] = veil.querySelectorAll("path");
    this.shown = 0; // what is on screen now
    this.held = 0; // how far the visitor has pulled
    this.done = false;
    if (still.matches) {
      pull.addEventListener("click", () => this.finish());
      this.draw(0);
      return;
    }
    let from = null;
    let moved = false;
    pull.addEventListener("pointerdown", (e) => {
      from = e.clientX;
      moved = false;
      pull.setPointerCapture(e.pointerId);
    });
    pull.addEventListener("pointermove", (e) => {
      if (from === null) return;
      const distance = Math.max(0, e.clientX - from, from - e.clientX);
      moved ||= distance > 6;
      this.held = Math.min(1, distance / (stage.clientWidth * 0.42));
    });
    for (const event of ["pointerup", "pointercancel"]) {
      pull.addEventListener(event, () => {
        from = null;
        if (moved) this.held = this.held > 0.22 ? 1 : 0;
      });
    }
    pull.addEventListener("click", () => {
      if (!moved) this.held = 1;
    });
    requestAnimationFrame((t) => this.tick(t));
  }

  tick(time) {
    if (this.done) return;
    const scrolled = Math.min(1, scrollY / Math.max(1, this.frame.clientHeight - this.stage.clientHeight));
    const goal = Math.max(scrolled, this.held);
    this.shown += (goal - this.shown) * (goal === 1 ? 0.035 : 0.12);
    if (goal === 1 && this.shown > 0.995) return this.finish();
    this.draw(this.shown, time);
    requestAnimationFrame((t) => this.tick(t));
  }

  draw(p, time = 0) {
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    const mid = h / 2;
    const ease = (x) => x * x * (3 - 2 * x);
    const straight = ease(Math.min(1, p / 0.5));
    const parted = Math.max(0, (p - 0.45) / 0.55);
    const gap = parted ** 2.2 * (mid + 60); // at the edges of the screen
    const belly = ease(Math.min(1, parted * 1.5)) * h * 0.62; // extra in the middle
    const edge = (sign) => `M0 ${mid + sign * gap}Q${w / 2} ${mid + sign * (gap + belly)} ${w} ${mid + sign * gap}`;
    this.veil.setAttribute("viewBox", `0 0 ${w} ${h}`);
    this.skyUp.setAttribute("d", edge(-1) + `V-5H0Z`);
    this.skyDown.setAttribute("d", edge(1) + `V${h + 5}H0Z`);
    this.lipUp.setAttribute("d", edge(-1));
    this.lipDown.setAttribute("d", edge(1));
    const sway = time / 1400;
    const reach = Math.min(h * 0.13, w * 0.24);
    this.yarn.setAttribute("d", curve(tangle(w, reach, Math.max(6, w / (reach * 1.05)), straight, sway).map(([x, y]) => [x, mid + y])));
    this.yarn.style.opacity = parted ? 0 : 1;
    this.lipUp.style.opacity = this.lipDown.style.opacity = parted ? 1 : 0;
    this.veil.style.setProperty("--gold", straight);
    const shift = gap + belly * 0.5;
    this.up.style.transform = `translateY(${-shift}px)`;
    this.down.style.transform = `translateY(${shift}px)`;
    this.up.style.opacity = this.down.style.opacity = 1 - ease(Math.min(1, parted * 1.3));
    this.pull.style.opacity = 1 - Math.min(1, straight * 1.4);
    this.pull.style.setProperty("--pulled", `${straight * w * 0.3}px`);
    document.documentElement.classList.toggle("opened", p > 0.62);
  }

  finish() {
    this.done = true;
    this.draw(1);
    this.frame.classList.add("done");
    this.pull.hidden = true;
    // If it was opened by hand, the extra scroll length is no longer needed.
    if (scrollY < 4) this.frame.style.height = "auto";
    this.onOpen();
  }
}
