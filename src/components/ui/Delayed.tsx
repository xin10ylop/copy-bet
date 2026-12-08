"use client";
import { useEffect, useState } from "react";

/**
 * Renders children only after `ms`. Use around skeletons: anything that loads faster than 300ms
 * should just appear, without a placeholder flashing for a split second.
 */
export function Delayed({ ms = 300, children }: { ms?: number; children: React.ReactNode }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return show ? <>{children}</> : null;
}

/** Shows `text` once something has taken longer than `ms`, so a wait never feels silent. */
export function SlowHint({ ms = 1000, text, className }: { ms?: number; text: string; className?: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShow(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return show ? (
    <p role="status" className={className ?? "mt-4 text-center text-[14px] text-ink-3"}>
      {text}
    </p>
  ) : null;
}
