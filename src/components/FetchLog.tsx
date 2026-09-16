import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronUp, Dot } from "lucide-react";
import type { FetchLogLine } from "@/lib/books.functions";

const ICON = {
  ok: Check,
  warn: AlertTriangle,
  info: Dot,
} as const;

/** A compact trace of what the fetcher just did, newest lines last. */
export function FetchLog({
  lines,
  title = "Fetch log",
  collapsedCount = 5,
}: {
  lines: FetchLogLine[] | undefined;
  title?: string;
  collapsedCount?: number;
}) {
  const [open, setOpen] = useState(false);
  if (!lines || lines.length === 0) return null;

  const shown = open ? lines : lines.slice(-collapsedCount);
  const hidden = lines.length - shown.length;

  return (
    <div className="mt-3 min-w-0 rounded-lg border border-line bg-paper-deep/40 p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="label min-w-0 truncate text-tint">
          {title} · {lines.length} steps
        </p>
        {lines.length > collapsedCount && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft transition-colors hover:text-ink"
          >
            {open ? "Less" : `All ${lines.length}`}
            {open ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          </button>
        )}
      </div>
      <ol className="mt-2 max-h-56 min-w-0 space-y-1 overflow-y-auto pr-1">
        {hidden > 0 && (
          <li className="font-mono text-[10px] text-ink-soft/70">…{hidden} earlier steps</li>
        )}
        {shown.map((line, i) => {
          const Icon = ICON[line.kind];
          return (
            <li key={`${line.ms}-${i}`} className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-start gap-2">
              <span className="mt-[3px] font-mono text-[9px] text-ink-soft/70">
                {(line.ms / 1000).toFixed(1)}s
              </span>
              <Icon
                className={`mt-[2px] size-3 shrink-0 ${
                  line.kind === "warn" ? "text-pencil" : line.kind === "ok" ? "text-tint" : "text-ink-soft"
                }`}
                aria-hidden="true"
              />
              <span className="min-w-0 break-words font-mono text-[11px] leading-snug text-ink-soft">
                {line.msg}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
