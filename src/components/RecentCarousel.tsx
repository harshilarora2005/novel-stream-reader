import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { BookRow } from "@/lib/books.functions";
import { CoverPlate } from "@/components/CoverPlate";
import { Button } from "@/components/ui/button";

/** The three most recently read books as a swipeable cover stack. */
export function RecentCarousel({ books }: { books: BookRow[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let dist = Infinity;
      [...el.children].forEach((c, i) => {
        const h = c as HTMLElement;
        const d = Math.abs(h.offsetLeft + h.offsetWidth / 2 - mid);
        if (d < dist) { dist = d; best = i; }
      });
      setActive(best);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [books.length]);

  const go = (i: number) => {
    const c = track.current?.children[i] as HTMLElement | undefined;
    c?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  };

  if (books.length === 0) {
    return (
      <section className="mx-auto max-w-[960px] px-5 py-8 sm:px-8">
        <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-ink-soft">
          Nothing on the go yet. Paste a link above and your first book lands here.
        </p>
      </section>
    );
  }

  const b = books[Math.min(active, books.length - 1)]!;
  const pct = Number.isFinite(b.progress) ? Math.min(100, Math.max(0, b.progress)) : 0;

  return (
    <section className="mx-auto max-w-[960px] py-8" aria-label="Recently read">
      <div
        ref={track}
        className="flex snap-x snap-mandatory items-center gap-4 overflow-x-auto px-[calc(50%-6.5rem)] pb-6 pt-2 [scrollbar-width:none] sm:px-[calc(50%-8rem)] [&::-webkit-scrollbar]:hidden"
      >
        {books.map((book, i) => (
          <button
            key={book.slug}
            type="button"
            onClick={() => go(i)}
            aria-label={`Show ${book.title}`}
            className={`w-52 shrink-0 snap-center transition-all duration-300 motion-reduce:transition-none sm:w-64 ${i === active ? "scale-100 opacity-100" : "scale-[0.82] opacity-60"}`}
          >
            {book.cover_url ? (
              <img src={book.cover_url} alt={`Cover of ${book.title}`} className="aspect-[2/3] w-full rounded-2xl object-cover shadow-[0_24px_50px_-18px_color-mix(in_oklab,var(--ink)_60%,transparent)]" />
            ) : (
              <CoverPlate className="aspect-[2/3] w-full rounded-2xl shadow-xl" />
            )}
          </button>
        ))}
      </div>
      {books.length > 1 && (
        <div className="flex justify-center gap-2" role="tablist">
          {books.map((book, i) => (
            <button key={book.slug} onClick={() => go(i)} aria-label={`Book ${i + 1}`} className={`size-2 rounded-full transition-colors ${i === active ? "bg-tint" : "bg-line"}`} />
          ))}
        </div>
      )}

      <div className="px-5 sm:px-8">
        <article key={b.slug} className="relative mx-auto mt-6 max-w-xl animate-fade-up overflow-hidden rounded-3xl border border-line bg-paper-deep/50 p-6">
          <span aria-hidden className="absolute right-6 top-0 h-9 w-6 bg-tint [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
          <Link to="/book/$slug" params={{ slug: b.slug }} className="block pr-8">
            <h2 className="line-clamp-2 font-display text-2xl font-semibold leading-tight">{b.title}</h2>
          </Link>
          <p className="mt-1 truncate text-sm text-ink-soft">{b.author || "Unknown author"}</p>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-ink/10">
            <div className="h-full rounded-full bg-tint transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 flex justify-between gap-3 text-xs text-ink-soft">
            <span className="truncate">Chapter {b.current_chapter} of {b.chapter_count ?? 0}</span>
            <span>{pct}%</span>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button asChild className="rounded-xl">
              <Link to="/read/$slug" params={{ slug: b.slug }}>Continue <ArrowRight aria-hidden /></Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link to="/book/$slug" params={{ slug: b.slug }}>Details</Link>
            </Button>
          </div>
        </article>
      </div>
    </section>
  );
}
