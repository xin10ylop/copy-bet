"use client";
import { motion } from "motion/react";

/**
 * Fade-and-rise on scroll, with the brand ease. It starts a little before the element comes on screen,
 * so you never scroll onto an empty space. `instant` is for above the fold: a CSS animation that plays
 * on first paint, without waiting for JavaScript to load.
 */
export function Reveal({ children, delay = 0, className, y = 28, instant = false }: { children: React.ReactNode; delay?: number; className?: string; y?: number; instant?: boolean }) {
  if (instant)
    return (
      <div className={["reveal-in", className].filter(Boolean).join(" ")} style={{ animationDelay: `${delay}s`, ["--reveal-y" as string]: `${y}px` }}>
        {children}
      </div>
    );
  return (
    <motion.div className={className} initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px 15% 0px" }} transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}
