// The five emotions section. Every design shares the same five buttons and the same replies.
// data-design on the section picks the design: 1 lanterns, 2 breath, 3 still water.
class Emotions {
  static hints = {
    1: ["แตะโคม แล้วปล่อยอารมณ์นั้นลอยขึ้นฟ้า", "Tap a lantern and let that feeling rise."],
    2: ["แตะดอกไม้ แล้วหายใจไปพร้อมกันหนึ่งครั้ง", "Tap a flower and take one breath with it."],
    3: ["แตะก้อนหิน แล้ววางมันลงในน้ำ", "Tap a stone and put it down in the water."],
  };
  static start = {
    1: ["คืนนี้ อยากวางเรื่องไหนลงก่อน", "What would you like to put down first?"],
    2: ["วางไหล่ลง แล้วเริ่มจากอารมณ์ไหนก็ได้", "Drop your shoulders. Begin with any feeling."],
    3: ["ก้อนไหนที่ถือไว้จนหนัก", "Which one has been heavy to carry?"],
  };
  static end = {
    1: ["ฟ้าสว่างขึ้นแล้ว ตรงนี้คือปัจจุบัน", "The sky is lighter now. This is the present."],
    2: ["ห้าลมหายใจ เบาลงแล้วใช่ไหม", "Five breaths. A little lighter?"],
    3: ["วางลงครบแล้ว มือของคุณว่างแล้ว", "All five are down. Your hands are free."],
  };
  static replies = {
    anger: ["โกรธได้ แล้วก็ค่อย ๆ วางได้", "It is fine to be angry, and fine to put it down."],
    sadness: ["ความเศร้าก็มีที่ให้ไหลออก", "Sadness has somewhere to go too."],
    fear: ["กลัวอยู่ ก็ยังก้าวต่อได้", "You can be afraid and still move."],
    guilt: ["ให้อภัยตัวเองได้นะ", "You are allowed to forgive yourself."],
    hurt: ["เจ็บมานาน พักตรงนี้ก่อน", "It has hurt for a while. Rest here a moment."],
  };

  constructor(root, { say, still }) {
    Object.assign(this, { root, say, still, released: new Set(), last: null, timers: [] });
    this.buttons = [...root.querySelectorAll(".emotion")];
    this.scenes = [...root.querySelectorAll(".scene")];
    this.$ = (id) => root.querySelector("#" + id);
    for (const b of this.buttons) b.onclick = () => this.release(b);
    this.$("again").onclick = () => {
      this.reset();
      this.scenes.find((s) => !s.hidden).querySelector("button").focus({ preventScroll: true });
    };
    this.sky = new Sky(this.$("sky"), root, still);
    this.water = new Water(this.$("water"), root, still);
    this.show(+root.dataset.design);
  }

  show(design) {
    this.design = design;
    this.root.dataset.design = design;
    for (const scene of this.scenes) scene.hidden = +scene.dataset.scene !== design;
    this.sky.on = design === 1;
    this.water.show(design === 3);
    this.reset();
  }

  reset() {
    this.timers.forEach(clearTimeout);
    this.breathing?.cancel();
    this.released.clear();
    this.last = null;
    for (const b of this.buttons) b.ariaPressed = "false";
    this.root.classList.remove("free");
    this.sky.clear();
    this.water.clear();
    this.flight?.forEach((f) => f.cancel());
    this.flight = [];
    this.$("heart")?.replaceChildren();
    this.$("lotus")?.style.removeProperty("--c");
    this.word = null;
    this.draw();
  }

  release(button) {
    const { key } = button.dataset;
    if (this.design === 2) this.breathe(button);
    if (this.design === 3) this.putDown(button, this.released.has(key));
    if (this.released.has(key)) return;
    this.released.add(key);
    this.last = key;
    button.ariaPressed = "true";
    if (this.released.size === 5) {
      this.root.classList.add("free");
      this.sky.fill();
      this.water.dawn();
    }
    this.draw();
  }

  // One slow breath: in for 3.4 seconds, out for 4.6.
  breathe(button) {
    this.timers.forEach(clearTimeout);
    this.breathing?.cancel();
    const colour = getComputedStyle(button).getPropertyValue("--c");
    this.$("lotus").style.setProperty("--c", colour);
    const picture = button.querySelector("picture");
    if (picture) this.$("heart").replaceChildren(picture.cloneNode(true));
    this.word = ["หายใจเข้า", "Breathe in"];
    this.draw();
    if (!this.still.matches) {
      this.breathing = this.$("lotus").querySelector("svg").animate(
        [
          { transform: "scale(.62)", easing: "cubic-bezier(.4,0,.4,1)" },
          { transform: "scale(1.02) rotate(18deg)", offset: 0.425, easing: "cubic-bezier(.4,0,.3,1)" },
          { transform: "scale(.62) rotate(36deg)" },
        ],
        8000,
      );
    }
    this.timers = [
      setTimeout(() => {
        this.word = ["หายใจออก", "Breathe out"];
        this.draw();
        this.scatter(colour);
      }, 3400),
      setTimeout(() => {
        this.word = null;
        this.draw();
      }, 8000),
    ];
  }

  // The feeling leaves with the breath, as petals.
  scatter(colour) {
    if (this.still.matches) return;
    const lotus = this.$("lotus");
    const reach = lotus.clientWidth * 0.95;
    for (let i = 0; i < 26; i++) {
      const petal = document.createElement("i");
      petal.className = "petal";
      petal.style.background = colour;
      lotus.append(petal);
      const angle = (i / 26) * 2 * Math.PI + Math.random() * 0.3;
      const at = (r, turn, scale) => `translate(${Math.cos(angle) * r}px,${Math.sin(angle) * r}px) rotate(${angle + turn}rad) scale(${scale})`;
      petal
        .animate([{ transform: at(reach * 0.3, 0, 0.4), opacity: 0.95 }, { transform: at(reach * (0.7 + Math.random() * 0.5), 2.5, 1.1), opacity: 0 }], {
          duration: 3000 + Math.random() * 1600,
          delay: Math.random() * 500,
          easing: "cubic-bezier(.1,.6,.3,1)",
          fill: "both",
        })
        .finished.finally(() => petal.remove());
    }
  }

  // The stone arcs into the pond and sinks. Tapping again only stirs the water.
  putDown(button, again) {
    const to = button.querySelector(".flower").getBoundingClientRect();
    const pond = this.root.getBoundingClientRect();
    const x = to.left + to.width / 2 - pond.left;
    const y = to.top + to.height / 2 - pond.top;
    const colour = getComputedStyle(button).getPropertyValue("--c");
    if (this.still.matches) return;
    if (again) return this.water.drop(x, y, 5);
    const stone = button.querySelector(".stone i");
    const from = stone.getBoundingClientRect();
    const dx = to.left + to.width / 2 - from.left - from.width / 2;
    const dy = to.top + to.height / 2 - from.top - from.height / 2;
    const at = (part, lift, scale, turn) => `translate(${dx * part}px,${dy * part - lift}px) rotate(${turn}deg) scale(${scale})`;
    this.flight.push(
      stone.animate(
        [
          { transform: at(0, 0, 1, 0), opacity: 1, easing: "cubic-bezier(.2,.7,.5,1)" },
          { transform: at(0.55, 70, 1.12, 40), opacity: 1, offset: 0.36, easing: "cubic-bezier(.5,0,.9,.5)" },
          { transform: at(1, 0, 0.72, 75), opacity: 1, offset: 0.62, easing: "cubic-bezier(.1,.6,.4,1)" },
          { transform: at(1, -14, 0.3, 95), opacity: 0 },
        ],
        1450,
      ),
    );
    this.timers.push(
      setTimeout(() => this.water.drop(x, y, 15, colour), 900),
      setTimeout(() => this.water.drop(x, y, -9), 1180),
      setTimeout(() => this.water.drop(x, y, 3), 1900),
    );
  }

  draw() {
    const { say, design } = this;
    this.$("hint").textContent = say(...Emotions.hints[design]);
    this.$("releaseText").textContent = say(
      ...(!this.last ? Emotions.start[design] : this.released.size === 5 ? Emotions.end[design] : Emotions.replies[this.last]),
    );
    if (design === 2) this.$("breathWord").textContent = this.word ? say(...this.word) : this.last ? "" : say("แตะดอกไม้", "Tap a flower");
    this.$("after").hidden = this.released.size < 5;
  }
}

// Night sky for the lanterns: quiet stars, then many small lanterns once all five are free.
class Sky {
  constructor(canvas, root, still) {
    Object.assign(this, { canvas, still, on: false, seen: false, lights: [] });
    this.pen = canvas.getContext("2d");
    this.stars = Array.from({ length: 70 }, () => [Math.random(), Math.random() * 0.7, 0.5 + Math.random(), Math.random() * 6.28]);
    new ResizeObserver(() => this.size()).observe(canvas);
    new IntersectionObserver(([entry]) => {
      this.seen = entry.isIntersecting;
      this.wake();
    }).observe(root);
  }

  size() {
    const sharp = Math.min(2, devicePixelRatio);
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * sharp;
    this.canvas.height = this.h * sharp;
    this.pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    this.paint(0);
  }

  fill() {
    if (!this.on || this.still.matches) return;
    this.lights = Array.from({ length: Math.round(Math.min(54, 14 + this.w / 28)) }, () => ({ x: Math.random(), delay: Math.random() * 7, near: 0.35 + Math.random() * 0.65, sway: Math.random() * 6.28 }));
    this.since = performance.now();
  }

  clear() {
    this.lights = [];
    this.wake();
    this.paint(0);
  }

  wake() {
    if (this.running || !this.on || !this.seen || this.still.matches) return;
    this.running = true;
    const step = (now) => {
      this.running = this.on && this.seen;
      this.paint(now);
      if (this.running) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  paint(now) {
    const { pen, w, h } = this;
    if (!w) return;
    pen.clearRect(0, 0, w, h);
    if (!this.on) return;
    pen.fillStyle = "#f6e3c3";
    for (const [x, y, r, phase] of this.stars) {
      pen.globalAlpha = 0.25 + 0.3 * Math.sin(now / 1400 + phase);
      pen.beginPath();
      pen.arc(x * w, y * h, r, 0, 7);
      pen.fill();
    }
    for (const { x, delay, near, sway } of this.lights) {
      const age = (now - this.since) / 1000 - delay;
      if (age < 0) continue;
      const size = 13 * near;
      const y = h + 20 - ((age * 34 * near) % (h + 40));
      const px = x * w + Math.sin(age * 0.5 + sway) * 14;
      const glow = pen.createRadialGradient(px, y, 0, px, y, size * 2.6);
      glow.addColorStop(0, "#ffcf8570");
      glow.addColorStop(1, "#ffcf8500");
      pen.globalAlpha = Math.min(1, age) * near;
      pen.fillStyle = glow;
      pen.fillRect(px - size * 3, y - size * 3, size * 6, size * 6);
      pen.fillStyle = "#ffdc9c";
      pen.beginPath();
      pen.roundRect(px - size * 0.4, y - size * 0.5, size * 0.8, size, [size * 0.36, size * 0.36, size * 0.16, size * 0.16]);
      pen.fill();
    }
    pen.globalAlpha = 1;
  }
}

// The pond. Ripples are real: each cell of a small grid is pulled towards its neighbours, then lit from above.
class Water {
  constructor(canvas, root, still) {
    Object.assign(this, { canvas, still, on: false, seen: false, light: 0, goal: 0, dye: [] });
    this.pen = canvas.getContext("2d");
    this.small = document.createElement("canvas");
    this.brush = this.small.getContext("2d");
    new ResizeObserver(() => this.size()).observe(canvas);
    new IntersectionObserver(([entry]) => {
      this.seen = entry.isIntersecting;
      this.wake();
    }).observe(root);
    // A hand moving over the water leaves a small trail.
    root.addEventListener("pointermove", (e) => {
      if (!this.running) return;
      const box = canvas.getBoundingClientRect();
      this.drop(e.clientX - box.left, e.clientY - box.top, 0.5);
    });
  }

  show(on) {
    this.on = on;
    this.canvas.hidden = !on;
    if (on) this.size();
    this.wake();
  }

  size() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!this.on || !w || (w === this.w && h === this.h)) return;
    this.cell = Math.max(3.5, w / 340);
    Object.assign(this, { w, h, cols: Math.ceil(w / this.cell) + 2, rows: Math.ceil(h / this.cell) + 2 });
    this.canvas.width = w;
    this.canvas.height = h;
    this.small.width = this.cols;
    this.small.height = this.rows;
    this.height = new Float32Array(this.cols * this.rows);
    this.speed = new Float32Array(this.cols * this.rows);
    this.picture = this.brush.createImageData(this.cols, this.rows);
    this.paint(0);
  }

  drop(x, y, force, colour) {
    if (!this.height) return;
    if (colour) this.dye.push({ x, y, colour, since: performance.now() });
    const { cols, rows, cell } = this;
    const reach = Math.abs(force) > 2 ? 7 : 3;
    const cx = Math.round(x / cell);
    const cy = Math.round(y / cell);
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const [px, py] = [cx + i, cy + j];
        const far = Math.hypot(i, j) / reach;
        if (far < 1 && px > 0 && py > 0 && px < cols - 1 && py < rows - 1) this.height[py * cols + px] -= force * 0.5 * (1 - far * far) ** 2;
      }
  }

  dawn() {
    this.goal = 1;
    if (this.still.matches) {
      this.light = 1;
      this.paint(0);
    }
  }

  clear() {
    this.goal = this.light = 0;
    this.dye = [];
    this.height?.fill(0);
    this.speed?.fill(0);
    this.paint(0);
  }

  wake() {
    if (this.running || !this.on || !this.seen || this.still.matches) return;
    this.running = true;
    let last = performance.now();
    let owed = 0;
    const step = (now) => {
      this.running = this.on && this.seen;
      owed = Math.min(50, owed + now - last);
      this.light += (this.goal - this.light) * (1 - Math.exp((last - now) / 1800));
      last = now;
      for (; owed >= 16; owed -= 16) this.move();
      this.paint(now);
      if (this.running) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  move() {
    const { cols, rows, height, speed } = this;
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1, i = y * cols + 1; x < cols - 1; x++, i++) {
        const pull = (height[i - 1] + height[i + 1] + height[i - cols] + height[i + cols]) / 4 - height[i];
        // Edges soak up the wave, so it leaves instead of bouncing back.
        const edge = Math.min(x, y, cols - 1 - x, rows - 1 - y);
        speed[i] = (speed[i] + pull * 0.5) * (edge < 14 ? 0.86 + edge * 0.009 : 0.986);
      }
    for (let i = 0; i < height.length; i++) height[i] = (height[i] + speed[i]) * 0.999;
  }

  paint(now) {
    if (!this.on || !this.height) return;
    const { cols, rows, height, light, picture, pen, w, h } = this;
    const { data } = picture;
    const t = now / 1000;
    for (let y = 0; y < rows; y++) {
      const down = y / rows;
      // Night plum above; at the end the lower water takes the colour of morning.
      const warm = light * Math.min(1, Math.max(0, (down - 0.3) / 0.35));
      const r = 45 + down * 26 + warm * 128;
      const g = 17 + down * 14 + warm * 72;
      const b = 40 + down * 28 + warm * 40;
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        const px = x * this.cell;
        const py = y * this.cell;
        const bend = Math.sin(px * 0.006 + t * 0.13) * 2.4 + Math.sin(py * 0.011 - px * 0.003 - t * 0.1) * 2;
        const swell = Math.sin(py * 0.085 + bend * 1.7 + t * 0.5) + Math.sin(py * 0.046 - px * 0.011 + bend - t * 0.35);
        const slope = x && y ? (height[i] - height[i - 1]) * 0.7 + (height[i] - height[i - cols]) : 0;
        const shine = Math.max(-1, Math.min(1.6, slope * 1.5)) + swell * 0.03 + Math.max(0, swell - 1.5) * 0.16;
        const o = i * 4;
        data[o] = r + shine * (shine > 0 ? 150 : 34);
        data[o + 1] = g + shine * (shine > 0 ? 122 : 22);
        data[o + 2] = b + shine * (shine > 0 ? 96 : 26);
        data[o + 3] = 255;
      }
    }
    this.brush.putImageData(picture, 0, 0);
    pen.globalAlpha = 1;
    pen.imageSmoothingQuality = "high";
    pen.drawImage(this.small, 0, 0, cols * this.cell, rows * this.cell);
    // The feeling's colour spreads through the water and thins out.
    this.dye = this.dye.filter((d) => now - d.since < 7000);
    for (const { x, y, colour, since } of this.dye) {
      const age = Math.max(0, (now - since) / 7000);
      const reach = 30 + 260 * (1 - (1 - age) ** 3);
      const cloud = pen.createRadialGradient(x, y, 0, x, y, reach);
      cloud.addColorStop(0, colour);
      cloud.addColorStop(1, "transparent");
      pen.globalAlpha = 0.6 * (1 - age) ** 1.5;
      pen.fillStyle = cloud;
      pen.fillRect(0, 0, w, h);
    }
    pen.globalAlpha = 1;
  }
}
