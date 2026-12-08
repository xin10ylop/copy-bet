"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";

/** The one way an error is shown inline: a soft red note that fades in and is read out by screen readers. */
export function ErrorNote({ error, className, id }: { error: string | null | undefined; className?: string; id?: string }) {
  return (
    <AnimatePresence initial={false}>
      {error && (
        <motion.p
          id={id}
          role="alert"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className={clsx("rounded-2xl bg-loss-soft px-4 py-3 text-left text-[14px] leading-snug text-ink", className)}
        >
          {error}
        </motion.p>
      )}
    </AnimatePresence>
  );
}
