import { Link } from "@tanstack/react-router";
import { BookMarked, CalendarDays, Highlighter, Library, NotebookPen } from "lucide-react";

export type LibraryTab = "today" | "shelf" | "stats" | "marks" | "notes";

/** Floating frosted-glass tab bar, Apple style. */
export function TabBar({ tab }: { tab: LibraryTab }) {
  const item = "flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full px-2 py-2 transition-colors";
  const on = "bg-ink/10 text-tint";
  const off = "text-ink-soft hover:text-ink";
  const label = "font-sans text-[10px] font-semibold";
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex w-[min(92vw,440px)] items-center gap-1 rounded-full border border-line/60 bg-paper/55 p-1.5 shadow-[0_10px_40px_-12px_color-mix(in_oklab,var(--ink)_45%,transparent)] backdrop-blur-2xl backdrop-saturate-150"
    >
      <Link to="/library" search={{}} className={`${item} ${tab === "today" ? on : off}`}>
        <BookMarked className="size-5" /><span className={label}>Today</span>
      </Link>
      <Link to="/library" search={{ tab: "shelf" }} className={`${item} ${tab === "shelf" ? on : off}`}>
        <Library className="size-5" /><span className={label}>Library</span>
      </Link>
      <Link to="/library" search={{ tab: "stats" }} className={`${item} ${tab === "stats" ? on : off}`}>
        <CalendarDays className="size-5" /><span className={label}>Diary</span>
      </Link>
      <Link to="/highlights" aria-current={tab === "marks" ? "page" : undefined} className={`${item} ${tab === "marks" ? on : off}`}>
        <Highlighter className="size-5" /><span className={label}>Marks</span>
      </Link>
      <Link to="/notes" aria-current={tab === "notes" ? "page" : undefined} className={`${item} ${tab === "notes" ? on : off}`}>
        <NotebookPen className="size-5" /><span className={label}>Notes</span>
      </Link>
    </nav>
  );
}
