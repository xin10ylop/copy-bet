"use client";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";

/** A quiet note when the phone loses its connection, so nothing fails silently. Disappears when it's back. */
export function OfflineBar() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return (
    <AnimatePresence>
      {offline && (
        <motion.div role="status" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-x-0 top-[max(10px,env(safe-area-inset-top))] z-40 flex justify-center px-4">
          <span className="rounded-full bg-ink px-4 py-2.5 text-[14px] font-medium text-bg shadow-[0_10px_30px_-10px_rgba(16,23,58,.5)]">You&apos;re offline. We&apos;ll pick up where you left off when you reconnect.</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
