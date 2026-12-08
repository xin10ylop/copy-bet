"use client";
import { animate, useInView } from "motion/react";
import { useEffect, useRef } from "react";

// Numbers count up from zero only the first time per app open; after that they just show up
// (it's fun once, then gets in the way). Any change after that still rolls, quickly, so you see it move.
let rolledThisOpen = false;

export function Ticker({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef<number | null>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prev.current === null) {
      if (rolledThisOpen || reduce) {
        node.textContent = format(value);
        prev.current = value;
        return;
      }
      if (!inView) return;
      rolledThisOpen = true;
      prev.current = 0;
    }
    if (prev.current === value || reduce) {
      node.textContent = format(value);
      prev.current = value;
      return;
    }
    const first = prev.current === 0 && node.textContent === format(0);
    const controls = animate(prev.current, value, { duration: first ? 0.9 : 0.4, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => (node.textContent = format(v)) });
    prev.current = value;
    return () => controls.stop();
  }, [value, inView, format]);
  return (
    <span ref={ref} className={className}>
      {rolledThisOpen ? format(value) : format(0)}
    </span>
  );
}
