import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getReadingCovers, getReadingDays } from "@/lib/books.functions";
import { localDay } from "@/lib/use-reading-timer";

const LEVELS = ["bg-ink/[0.06]", "bg-tint/25", "bg-tint/45", "bg-tint/70", "bg-tint"];
const level = (sec: number) => (sec < 60 ? 0 : sec < 600 ? 1 : sec < 1800 ? 2 : sec < 3600 ? 3 : 4);

/** Month view of reading activity; "Covers" shows the day's most-read book. */
export function ReadingCalendar() {
  const fetchDays = useServerFn(getReadingDays);
  const fetchCovers = useServerFn(getReadingCovers);
  const days = useQuery({ queryKey: ["reading-days"], queryFn: () => fetchDays(), staleTime: 60_000 });
  const covers = useQuery({ queryKey: ["reading-covers"], queryFn: () => fetchCovers(), staleTime: 60_000 });
  const [mode, setMode] = useState<"days" | "covers">("days");
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });

  const secs = new Map((days.data ?? []).map((d) => [d.day, d.seconds]));
  const cov = new Map((covers.data ?? []).map((c) => [c.day, c]));
  const y = month.getFullYear();
  const m = month.getMonth();
  const lead = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const today = localDay();
  const now = new Date();
  const atCurrent = y === now.getFullYear() && m === now.getMonth();
  const shift = (n: number) => setMonth(new Date(y, m + n, 1));

  return (
    <section className="mx-auto max-w-[960px] px-5 py-6 sm:px-8">
      <div className="mx-auto max-w-xl">
        <h2 className="font-display text-xl font-semibold">Reading calendar</h2>
        <div className="mt-4 flex items-center justify-between rounded-2xl border border-line bg-paper-deep/40 px-2 py-2">
          <button onClick={() => shift(-1)} aria-label="Previous month" className="rounded-full p-2 text-tint hover:bg-ink/5"><ChevronLeft className="size-5" /></button>
          <p className="font-semibold">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
          <button onClick={() => shift(1)} disabled={atCurrent} aria-label="Next month" className="rounded-full p-2 text-tint hover:bg-ink/5 disabled:text-ink-soft disabled:opacity-40"><ChevronRight className="size-5" /></button>
        </div>
        <div className="mt-3 grid grid-cols-2 rounded-2xl border border-line bg-paper-deep/40 p-1" role="tablist">
          {(["days", "covers"] as const).map((k) => (
            <button key={k} role="tab" aria-selected={mode === k} onClick={() => setMode(k)} className={`rounded-xl py-2 text-sm font-semibold capitalize transition-colors ${mode === k ? "bg-paper text-tint shadow-sm" : "text-ink-soft"}`}>{k}</button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-7 gap-1.5 text-center text-[11px] text-ink-soft">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <span key={d}>{d}</span>)}
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1.5">
          {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
          {Array.from({ length: count }, (_, i) => {
            const key = localDay(new Date(y, m, i + 1));
            const s = secs.get(key) ?? 0;
            const c = cov.get(key);
            const lv = level(s);
            const isToday = key === today;
            const ring = isToday ? "ring-2 ring-tint ring-offset-1 ring-offset-paper" : "";
            const label = `${key}: ${Math.round(s / 60)} min${c ? `, mostly ${c.title}` : ""}`;
            if (mode === "covers" && c) {
              return (
                <Link key={key} to="/book/$slug" params={{ slug: c.slug }} title={label} aria-label={label} className={`relative aspect-[3/4] overflow-hidden rounded-lg bg-ink/[0.06] ${ring}`}>
                  {c.cover_url ? <img src={c.cover_url} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center bg-tint/40 p-0.5 text-[8px] leading-tight text-ink">{c.title.slice(0, 18)}</span>}
                  <span className="absolute right-0.5 top-0.5 rounded bg-paper/80 px-1 text-[9px] font-semibold text-ink">{i + 1}</span>
                </Link>
              );
            }
            return (
              <div key={key} title={label} aria-label={label} className={`${mode === "covers" ? "aspect-[3/4]" : "aspect-square"} rounded-lg p-1 text-right text-[11px] font-semibold ${LEVELS[lv]} ${lv >= 3 ? "text-paper" : "text-ink"} ${ring}`}>{i + 1}</div>
            );
          })}
        </div>
        <div className="mt-4 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">
          Less {LEVELS.map((c) => <span key={c} className={`size-3.5 rounded ${c}`} />)} More
        </div>
      </div>
    </section>
  );
}
