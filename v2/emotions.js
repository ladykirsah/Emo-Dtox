// The five emotions section. Every design shares the same five buttons and the same replies.
// data-design on the section picks the design: 1 lanterns, 2 breath, 3 windows.
class Emotions {
  static hints = {
    1: ["แตะโคม แล้วปล่อยอารมณ์นั้นลอยขึ้นฟ้า", "Tap a lantern and let that feeling rise."],
    2: ["แตะดอกไม้ แล้วหายใจไปพร้อมกันหนึ่งครั้ง", "Tap a flower and take one breath with it."],
    3: ["แตะหน้าต่าง แล้วเปิดให้แสงเข้ามา", "Tap a window and let the light in."],
  };
  static start = {
    1: ["คืนนี้ อยากวางเรื่องไหนลงก่อน", "What would you like to put down first?"],
    2: ["วางไหล่ลง แล้วเริ่มจากอารมณ์ไหนก็ได้", "Drop your shoulders. Begin with any feeling."],
    3: ["บานไหนที่ปิดไว้นานที่สุด", "Which one has been closed the longest?"],
  };
  static end = {
    1: ["ฟ้าสว่างขึ้นแล้ว ตรงนี้คือปัจจุบัน", "The sky is lighter now. This is the present."],
    2: ["ห้าลมหายใจ เบาลงแล้วใช่ไหม", "Five breaths. A little lighter?"],
    3: ["เปิดครบทุกบาน แสงเข้ามาแล้ว", "Every window is open. The light is in."],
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
      this.scenes[this.design - 1].querySelector("button").focus({ preventScroll: true });
    };
    this.sky = new Sky(this.$("sky"), root, still);
    this.show(+root.dataset.design);
  }

  show(design) {
    this.design = design;
    this.root.dataset.design = design;
    this.scenes.forEach((scene, i) => (scene.hidden = i !== design - 1));
    this.sky.on = design === 1;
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
    this.$("heart").replaceChildren();
    this.$("lotus").style.removeProperty("--c");
    this.word = null;
    this.draw();
  }

  release(button) {
    const { key } = button.dataset;
    if (this.design === 2) this.breathe(button);
    if (this.released.has(key)) return;
    this.released.add(key);
    this.last = key;
    button.ariaPressed = "true";
    if (this.released.size === 5) {
      this.root.classList.add("free");
      this.sky.fill();
    }
    this.draw();
  }

  // One slow breath: in for 3.4 seconds, out for 4.6.
  breathe(button) {
    this.timers.forEach(clearTimeout);
    this.breathing?.cancel();
    const colour = getComputedStyle(button).getPropertyValue("--c");
    this.$("lotus").style.setProperty("--c", colour);
    const picture = button.querySelector("img");
    if (picture) this.$("heart").replaceChildren(picture.cloneNode());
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

  draw() {
    const { say, design } = this;
    this.$("hint").textContent = say(...Emotions.hints[design]);
    this.$("releaseText").textContent = say(
      ...(!this.last ? Emotions.start[design] : this.released.size === 5 ? Emotions.end[design] : Emotions.replies[this.last]),
    );
    this.$("breathWord").textContent = this.word ? say(...this.word) : this.last ? "" : say("แตะดอกไม้", "Tap a flower");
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
