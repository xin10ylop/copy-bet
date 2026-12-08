"use client";
import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";

const COLORS = ["#1652f0", "#d4ff4f", "#6f93ff", "#0fa968", "#ffb547", "#ff6b84"];

/** A one-off burst of confetti for the app's biggest moments (first follow). Nothing on reduced motion. */
export function Confetti({ count = 36 }: { count?: number }) {
  const reduce = useReducedMotion();
  const bits = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + (i % 3) * 0.3;
        const d = 90 + ((i * 37) % 80);
        return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8 - 40, r: ((i * 53) % 360) - 180, c: COLORS[i % COLORS.length], w: 6 + (i % 3) * 2, round: i % 4 === 0, delay: (i % 5) * 0.015 };
      }),
    [count],
  );
  if (reduce) return null;
  return (
    <div className="pointer-events-none absolute top-1/2 left-1/2 h-0 w-0" aria-hidden>
      {bits.map((b, i) => (
        <motion.span
          key={i}
          className="absolute block"
          style={{ width: b.w, height: b.round ? b.w : b.w * 1.8, background: b.c, borderRadius: b.round ? 999 : 2 }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 0.6 }}
          animate={{ x: b.x, y: [0, b.y, b.y + 140], rotate: b.r * 3, opacity: [1, 1, 0], scale: 1 }}
          transition={{ duration: 1.3, delay: b.delay, ease: [0.22, 1, 0.36, 1], times: [0, 0.45, 1] }}
        />
      ))}
    </div>
  );
}
