"use client";
import { animate } from "motion/react";
import { useEffect, useRef } from "react";

// The real number shows from the first paint (no counting up from 0, which read as "0 bets" until you scrolled).
// When the value changes later (a filter, a refresh), it rolls quickly from the old value so you see it move.
export function Ticker({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(value);
  useEffect(() => {
    const node = ref.current;
    const from = prev.current;
    prev.current = value;
    if (!node || from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (node) node.textContent = format(value);
      return;
    }
    const controls = animate(from, value, { duration: 0.4, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => (node.textContent = format(v)) });
    return () => {
      controls.stop();
      node.textContent = format(value);
    };
  }, [value, format]);
  return (
    <span ref={ref} className={className}>
      {format(value)}
    </span>
  );
}
