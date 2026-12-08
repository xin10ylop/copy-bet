"use client";
import { useEffect, useRef } from "react";

// Pixel-art (ordered-dithered) background for the hero, in CopyBet colours.
// Slow blue waves, densest on the headline side (left on laptops, top on phones) and fading to light behind
// the phone, with a lime "profit line" rising across them. Behind the element marked `data-dither-avoid`
// (the headline block, measured live) the pixels never get too pale, so the white text stays readable.
// One low-resolution canvas scaled up with crisp pixels; ~12 fps, paused when off-screen or the tab is hidden.

// 8x8 Bayer matrix, normalised to 0..1 thresholds.
const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64);

// Light → dark brand blues.
const PALETTE = ["#f4f7ff", "#e3eaff", "#c9d7ff", "#9fb8ff", "#6f93ff", "#3b6cf5", "#1652f0"].map((h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
]);
const LIME = [212, 255, 79];

// Value noise from a fixed random lattice (no trig per pixel, so it stays cheap on phones).
const N = 256;
const LATTICE = (() => {
  let s = 1234567;
  const a = new Float32Array(N * N);
  for (let i = 0; i < a.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    a[i] = s / 4294967296;
  }
  return a;
})();
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = xi & (N - 1), y0 = yi & (N - 1), x1 = (x0 + 1) & (N - 1), y1 = (y0 + 1) & (N - 1);
  const a = LATTICE[y0 * N + x0], b = LATTICE[y0 * N + x1], c = LATTICE[y1 * N + x0], d = LATTICE[y1 * N + x1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number) => noise(x, y) * 0.6 + noise(x * 2.1 + 17, y * 2.1 + 9) * 0.3 + noise(x * 4.3 + 41, y * 4.3 + 23) * 0.1;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const INTRO = 1.4; // seconds for the pixels to dissolve in
const LIVE_FOR = 6; // seconds the waves drift before the picture holds still

export function DitherField({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d", { alpha: false });
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Save battery: hold still when the battery is low and not charging (the closest signal the web has to Low Power Mode).
    let saving = false;
    type Battery = { level: number; charging: boolean; addEventListener: (t: string, f: () => void) => void };
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    nav.getBattery?.()
      .then((b) => {
        const check = () => {
          saving = !b.charging && b.level <= 0.2;
          start();
        };
        b.addEventListener("levelchange", check);
        b.addEventListener("chargingchange", check);
        check();
      })
      .catch(() => {});

    let w = 0, h = 0, wide = true;
    let img: ImageData | null = null;
    let mask = new Float32Array(0); // 1 on the text block, fading to 0 around it
    const avoid = canvas.parentElement?.querySelector<HTMLElement>("[data-dither-avoid]") ?? null;

    // 1 on the text block, fading to 0 over ~260 CSS px around it, with a wobbly (noisy) edge.
    const buildMask = (cr: DOMRect, scale: number) => {
      mask = new Float32Array(w * h);
      if (!avoid) return;
      const r = avoid.getBoundingClientRect();
      const x0 = (r.left - cr.left) / scale, x1 = (r.right - cr.left) / scale;
      const y0 = (r.top - cr.top) / scale, y1 = (r.bottom - cr.top) / scale;
      const fade = 260 / scale, wobble = 90 / scale;
      for (let y = 0; y < h; y++) {
        const dy = Math.max(y0 - y, 0, y - y1);
        for (let x = 0; x < w; x++) {
          const dx = Math.max(x0 - x, 0, x - x1);
          const out = Math.sqrt(dx * dx + dy * dy); // 0 inside the text block → mask exactly 1 there
          const dist = out + (fbm(x / 22, y / 22) - 0.5) * wobble * smooth(0, 24 / scale, out);
          mask[y * w + x] = 1 - smooth(16 / scale, fade, dist);
        }
      }
    };
    let raf = 0, last = 0, visible = true;
    const t0 = performance.now();
    // Everything that doesn't move is computed once per size (resize); a frame only moves the waves.
    let baseF = new Float32Array(0), phaseF = new Float32Array(0), thF = new Float32Array(0), lineBase = new Float32Array(0);
    const prepare = () => {
      const aspect = w / h;
      baseF = new Float32Array(w * h);
      phaseF = new Float32Array(w * h);
      thF = new Float32Array(w * h);
      lineBase = new Float32Array(w);
      for (let x = 0; x < w; x++) {
        const nx = x / w;
        lineBase[x] = (wide ? 0.9 - nx * 0.62 : 0.97 - nx * 0.4) + (noise(nx * 9, 3.7) - 0.5) * 0.09;
      }
      for (let y = 0, i = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++, i++) {
          const mx = 1 - x / w, my = wide ? ny : 1 - ny;
          baseF[i] = smooth(0.2, 1.05, mx * 0.8 + my * 0.45);
          phaseF[i] = mx * aspect * 3.2 + my * 4.2 + fbm(mx * aspect * 1.6, my * 1.6) * 5.5;
          thF[i] = BAYER[(y & 7) * 8 + (x & 7)];
        }
      }
    };

    const draw = (t: number) => {
      if (!img || baseF.length !== w * h) return;
      const data = img.data;
      const intro = reduced ? 1 : clamp01(t / INTRO);
      const lineY = new Float32Array(w);
      for (let x = 0; x < w; x++) lineY[x] = lineBase[x] + Math.sin((x / w) * 11 + t * 0.5) * 0.012;
      const shift = t * 0.35;
      const top = PALETTE.length - 1;
      let o = 0;
      for (let y = 0, i = 0; y < h; y++) {
        const ny = y / h;
        for (let x = 0; x < w; x++, i++) {
          const th = thF[i];
          const m = mask[i];
          const base = baseF[i];
          let v = th > intro ? base * 0.8 : clamp01(base * 0.62 + (0.5 + 0.5 * Math.sin(phaseF[i] - shift)) * (0.18 + base * 0.42));
          if (v < 0.86 * m) v = 0.86 * m; // behind the white text: never paler than brand blue
          let c: number[];
          const d = Math.abs(ny - lineY[x]) * h; // distance to the profit line, in pixels
          const glow = d < 4 && x / w < intro * 1.15 ? (d < 1 ? 1 : (1 - (d - 1) / 3) * 0.55) * clamp01(1 - m * 2.5) : 0;
          if (glow > th) c = LIME;
          else {
            const p = v * top;
            const k = p | 0;
            c = PALETTE[k >= top ? top : p - k > th ? k + 1 : k];
          }
          data[o++] = c[0];
          data[o++] = c[1];
          data[o++] = c[2];
          data[o++] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    };

    const resize = () => {
      const r = canvas.getBoundingClientRect();
      wide = r.width >= 900;
      const scale = r.width < 700 ? 5 : 4; // CSS pixels per art pixel
      const nw = Math.max(60, Math.floor(r.width / scale)), nh = Math.max(40, Math.floor(r.height / scale));
      if (nw !== w || nh !== h) {
        w = nw;
        h = nh;
        canvas.width = w;
        canvas.height = h;
        img = ctx.createImageData(w, h);
      }
      buildMask(r, scale);
      prepare();
      draw(Math.min(LIVE_FOR, (performance.now() - t0) / 1000));
    };

    const loop = (now: number) => {
      raf = 0;
      if (!visible || document.hidden || saving) return;
      if ((now - t0) / 1000 > LIVE_FOR) return; // the art holds still after the intro: no work while you read
      // pixel art doesn't need 60 fps: ~20 fps during the dissolve-in, ~12 fps after (light on the CPU)
      if (now - last >= ((now - t0) / 1000 < INTRO ? 50 : 83)) {
        last = now;
        draw((now - t0) / 1000);
      }
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (!reduced && !saving && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    if (avoid) ro.observe(avoid);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });
    io.observe(canvas);
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", start);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full [image-rendering:pixelated] ${className}`} />;
}
