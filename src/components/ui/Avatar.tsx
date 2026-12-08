"use client";
/* eslint-disable @next/next/no-img-element */
import clsx from "clsx";
import { useState } from "react";

const PALETTES = [
  ["#1652F0", "#D4FF4F"],
  ["#FF7A59", "#FFD3A8"],
  ["#12B76A", "#C9F7DF"],
  ["#8B5CF6", "#E3D7FF"],
  ["#0EA5E9", "#C7EEFF"],
  ["#F43F5E", "#FFD1DA"],
  ["#F59E0B", "#FFEBB8"],
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Polymarket profile pictures are often 1000px+; ask a resizing proxy for one at the size we draw (2× for sharp screens). */
function sized(src: string, size: number) {
  if (!/^https:\/\//.test(src)) return src;
  const px = Math.min(256, Math.ceil((size * 2) / 32) * 32);
  return `https://wsrv.nl/?url=${encodeURIComponent(src)}&w=${px}&h=${px}&fit=cover&output=webp`;
}

/** Profile picture (it blurs in over a soft colour, never a blank box), or a friendly generated blob when there's none. */
export function Avatar({ address, src, name, size = 44, className }: { address: string; src?: string | null; name?: string; size?: number; className?: string }) {
  const h = hash(address);
  const [a, b] = PALETTES[h % PALETTES.length];
  const initial = (name ?? "?").replace(/^0x/i, "").trim().charAt(0).toUpperCase() || "?";
  const [loaded, setLoaded] = useState(false);
  // 0: resized copy, 1: the original (if the proxy fails), 2: give up and show the initial
  const [attempt, setAttempt] = useState(0);
  const broken = attempt >= 2;
  const blob = `radial-gradient(circle at ${20 + (h % 60)}% ${15 + (h % 50)}%, ${b}, ${a} 70%)`;
  return (
    <span className={clsx("relative inline-flex shrink-0 overflow-hidden rounded-full", className)} style={{ width: size, height: size, background: blob }}>
      {src && !broken ? (
        <img
          src={attempt === 0 ? sized(src, size) : src}
          alt={name ? `${name}'s profile picture` : ""}
          width={size}
          height={size}
          className="blur-in h-full w-full object-cover"
          data-loading={loaded ? undefined : ""}
          loading="lazy"
          decoding="async"
          ref={(el) => {
            // cached images can finish before React attaches onLoad
            if (el?.complete && el.naturalWidth && !loaded) setLoaded(true);
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setAttempt((n) => n + 1)}
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center font-semibold" style={{ color: "#fff", fontSize: size * 0.42 }} aria-hidden>
          {initial}
        </span>
      )}
    </span>
  );
}
