import type { Season } from "@/lib/trophy/showcase";

const accents: Record<Season, string> = {
  winter: "#beeaff", spring: "#ffacc7", summer: "#ffe695", autumn: "#ff9d50",
};

// Render only while the full-screen entrance is open. Distances and velocities
// use CSS pixels, so a high-DPI screen doesn't change the speed of the flight.
export function entranceLights(canvas: HTMLCanvasElement, season: Season, opening: boolean) {
  const ctx = canvas.getContext("2d");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (!ctx || motion.matches) return;
  let width = 0, height = 0;
  function size() {
    const scale = Math.min(window.devicePixelRatio || 1, 1.6);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx!.setTransform(scale, 0, 0, scale, 0, 0);
  }
  size();
  const observer = new ResizeObserver(size);
  observer.observe(canvas);

  // A single glow texture for each tint keeps shadows off the animation loop.
  const lights = ["#ffcc68", "#fff1bc", accents[season]].map(color => {
    const light = document.createElement("canvas");
    light.width = light.height = 48;
    const brush = light.getContext("2d")!;
    const gradient = brush.createRadialGradient(24, 24, 0, 24, 24, 24);
    gradient.addColorStop(0, "#fff");
    gradient.addColorStop(.14, color);
    gradient.addColorStop(.28, color + "70");
    gradient.addColorStop(1, color + "00");
    brush.fillStyle = gradient;
    brush.fillRect(0, 0, 48, 48);
    return light;
  });
  const motes = Array.from({ length: Math.min(155, Math.ceil(width / 8)) }, (_, i) => ({
    x: Math.random(), y: Math.random(), phase: Math.random() * Math.PI * 2,
    size: 2 + Math.random() ** 3 * 8, speed: .016 + Math.random() * .04, tint: i % 3,
  }));
  const sparks = opening ? Array.from({ length: 148 }, (_, i) => ({
    theta: Math.random() * Math.PI * 2, launch: .58 + Math.random() * .72,
    speed: .25 + Math.random() * .8, life: .78 + Math.random() * 1.45,
    tint: i % 3,
  })) : [];
  const downward = season === "winter" || season === "autumn";
  let elapsed = 0, id = 0, last = performance.now();
  function restartClock() {
    last = performance.now();
  }
  document.addEventListener("visibilitychange", restartClock);
  function paint(now: number) {
    if (!ctx || motion.matches) return;
    elapsed += Math.max(0, (now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = "lighter";
    for (const m of motes) {
      const turn = m.phase + elapsed * 1.4;
      const x = m.x * width + 22 * Math.sin(turn * .47);
      const y = ((m.y + (downward ? 1 : -1) * elapsed * m.speed) % 1 + 1) % 1 * height;
      const r = m.size;
      ctx.globalAlpha = (.5 + .4 * Math.sin(turn * 1.6)) * (Math.abs(x / width - .5) < .21 ? .52 : 1);
      ctx.drawImage(lights[m.tint], x - r, y - r, 2 * r, 2 * r);
      if (r > 7 && Math.sin(turn * 1.6) > .82) {
        ctx.drawImage(lights[m.tint], x - r * 1.5, y - 1, r * 3, 2);
        ctx.drawImage(lights[m.tint], x - 1, y - r * 1.9, 2, r * 3.8);
      }
    }
    // The lock releases in a sweeping arc. Drag slows the sparks while gravity
    // bends the trails down independently of screen refresh rate.
    for (const s of sparks) {
      const age = elapsed - s.launch;
      if (age < 0 || age >= s.life) continue;
      const speed = Math.min(width, height * 1.58) * s.speed;
      const travel = (1 - Math.exp(-age * 1.85)) / 1.85;
      const vx = Math.cos(s.theta) * speed;
      const vy = Math.sin(s.theta) * speed * .65 - height * .12;
      const x = width * .5 + vx * travel;
      const y = height * .5 + vy * travel + height * .087 * age * age;
      ctx.globalAlpha = (1 - age / s.life) ** 1.3;
      ctx.strokeStyle = s.tint === 2 ? accents[season] : "#ffce7a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      const tail = Math.min(age, .021) * Math.exp(-age * 1.85);
      ctx.moveTo(x - vx * tail, y - vy * tail - height * .0036 * age);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.drawImage(lights[s.tint], x - 9, y - 9, 18, 18);
    }
    // Follow a spark from the lock to the Texas star on the cup. The final
    // glint lands on the last chord of the title music, in both crops.
    if (opening && elapsed > 1.42 && elapsed < 5.1) {
      const wide = width / height > 1.2;
      const x = wide ? .72 * width : Math.max(.5 * width, width - .28 * 1.62 * height);
      const y = height * (wide ? .37 : .2);
      const dx = width / 2 - x, dy = height / 2 - y;
      const phase = (elapsed - 1.42) / 2.48;
      for (let i = 38; i >= 0; i--) {
        const t = phase - i * .004;
        if (t < 0 || t > 1) continue;
        const angle = -t * 7.4;
        const distance = (1 - t) ** 1.12;
        const u = x + distance * (dx * Math.cos(angle) - dy * Math.sin(angle));
        const v = y + distance * (dy * Math.cos(angle) + .52 * dx * Math.sin(angle));
        const r = i ? 7 - i * .12 : 18;
        ctx.globalAlpha = .89 * (1 - i / 38) ** 2;
        ctx.drawImage(lights[1], u - r, v - r, r * 2, r * 2);
      }
      const glow = Math.sin(Math.PI * Math.max(0, Math.min(1, (elapsed - 3.82) / 1.25))) ** 2;
      const radius = Math.min(height, width) * .12 * glow;
      ctx.globalAlpha = glow;
      ctx.drawImage(lights[0], x - radius, y - radius, radius * 2, radius * 2);
      ctx.drawImage(lights[1], x - radius * 2, y - 4, radius * 4, 8);
      ctx.drawImage(lights[1], x - 4, y - radius, 8, radius * 2);
    }
    id = requestAnimationFrame(paint);
  }
  id = requestAnimationFrame(paint);
  return () => {
    cancelAnimationFrame(id);
    document.removeEventListener("visibilitychange", restartClock);
    observer.disconnect();
  };
}
