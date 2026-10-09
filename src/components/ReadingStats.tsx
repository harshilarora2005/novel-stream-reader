import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Clock, Flame, Feather, Trophy } from "lucide-react";
import { getReadingDays } from "@/lib/books.functions";
import { localDay } from "@/lib/use-reading-timer";

export function ReadingStats({ finished }: { finished: number }) {
  const fetchDays = useServerFn(getReadingDays);
  const q = useQuery({ queryKey: ["reading-days"], queryFn: () => fetchDays(), staleTime: 60_000 });
  const days = q.data ?? [];
  const byDay = new Map(days.map((d) => [d.day, d]));

  const today = byDay.get(localDay())?.seconds ?? 0;
  let streak = 0;
  const d = new Date();
  if (!byDay.get(localDay(d))?.seconds) d.setDate(d.getDate() - 1);
  while ((byDay.get(localDay(d))?.seconds ?? 0) >= 60) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  const week: { day: string; min: number }[] = [];
  let weekWords = 0;
  for (let i = 6; i >= 0; i--) {
    const x = new Date();
    x.setDate(x.getDate() - i);
    const r = byDay.get(localDay(x));
    week.push({ day: "SMTWTFS"[x.getDay()]!, min: Math.round((r?.seconds ?? 0) / 60) });
    weekWords += r?.words ?? 0;
  }
  const maxMin = Math.max(10, ...week.map((w) => w.min));
  const totalMin = Math.round(days.reduce((a, r) => a + r.seconds, 0) / 60);

  const tiles = [
    { icon: Clock, label: "Today", value: `${Math.round(today / 60)} min`, sub: `${totalMin.toLocaleString()} min total` },
    { icon: Flame, label: "Streak", value: `${streak} day${streak === 1 ? "" : "s"}`, sub: streak ? "keep it glowing" : "read a minute today" },
    { icon: Feather, label: "Words / day", value: Math.round(weekWords / 7).toLocaleString(), sub: "last 7 days" },
    { icon: Trophy, label: "Finished", value: String(finished), sub: finished === 1 ? "book" : "books" },
  ];

  return (
    <section className="mx-auto max-w-[960px] px-5 pb-2 sm:px-8">
      <div className="grid gap-3 rounded-2xl border border-line bg-paper-deep/30 p-4 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.map(({ icon: Icon, label, value, sub }) => (
            <div key={label} className="min-w-0">
              <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft"><Icon className="size-3.5" />{label}</p>
              <p className="mt-1 font-display text-xl font-semibold">{value}</p>
              <p className="truncate text-[11px] text-ink-soft">{sub}</p>
            </div>
          ))}
        </div>
        <div className="flex items-end justify-between gap-1.5" aria-label="Minutes read over the last 7 days">
          {week.map((w, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div className="flex h-14 w-full items-end">
                <div className="w-full rounded-t bg-tint/70" style={{ height: `${Math.max(4, (w.min / maxMin) * 100)}%`, opacity: w.min ? 1 : 0.25 }} title={`${w.min} min`} />
              </div>
              <span className="font-mono text-[9px] text-ink-soft">{w.day}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
