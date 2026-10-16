import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { logReading } from "@/lib/books.functions";

export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Counts active reading seconds (tab visible + recent interaction) and syncs them. */
export function useReadingTimer(bookId?: string) {
  const log = useServerFn(logReading);
  const pending = useRef({ seconds: 0, words: 0 });
  const lastActive = useRef(Date.now());
  const book = useRef(bookId);
  book.current = bookId;

  const flush = () => {
    const { seconds, words } = pending.current;
    if (seconds < 5 && words === 0) return;
    pending.current = { seconds: 0, words: 0 };
    void log({ data: { day: localDay(), seconds: Math.min(3600, seconds), words, bookId: book.current } }).catch(() => {
      pending.current.seconds += seconds;
      pending.current.words += words;
    });
  };

  useEffect(() => {
    const bump = () => (lastActive.current = Date.now());
    const evs = ["scroll", "touchstart", "keydown", "mousemove"] as const;
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const tick = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - lastActive.current < 120_000) {
        pending.current.seconds += 5;
      }
    }, 5000);
    const sync = setInterval(flush, 60_000);
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(tick);
      clearInterval(sync);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { addWords: (w: number) => (pending.current.words += w) };
}
