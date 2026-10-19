import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import type { BookRow } from "@/lib/books.functions";
import { CoverPlate } from "@/components/CoverPlate";
import { Button } from "@/components/ui/button";

function BookCover({ book, className }: { book: BookRow; className: string }) {
  return book.cover_url ? (
    <img src={book.cover_url} alt={`Cover of ${book.title}`} className={className} />
  ) : (
    <CoverPlate className={className} />
  );
}

/** Swipeable on phones; an editorial recent-reading spread on wide screens. */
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

  const b = books[Math.min(active, books.length - 1)] ?? books[0];
  if (!b) return null;
  const pct = Number.isFinite(b.progress) ? Math.min(100, Math.max(0, b.progress)) : 0;
  const featured = books[0];
  const companions = books.slice(1, 3);

  return (
    <section className="mx-auto max-w-[1180px] py-8" aria-label="Recently read">
      <div className="hidden lg:block px-8">
        <div className="mb-5 flex items-end justify-between border-b border-line pb-3">
          <div>
            <p className="label text-tint">Back in the story</p>
            <h2 className="mt-2 font-display text-2xl font-semibold">Recently read</h2>
          </div>
          <span className="font-mono text-[10px] uppercase text-ink-soft">Latest {books.length}</span>
        </div>
        <div className="grid gap-7 xl:grid-cols-[minmax(0,1.6fr)_minmax(250px,0.9fr)]">
          {featured && (
            <article className="grid min-w-0 grid-cols-[minmax(150px,0.72fr)_minmax(0,1fr)] gap-6 rounded-xl border border-line bg-paper-deep/40 p-5 xl:gap-8 xl:p-6">
              <Link to="/read/$slug" params={{ slug: featured.slug }} aria-label={`Resume ${featured.title}`} className="block min-w-0 self-start">
                <BookCover book={featured} className="aspect-[2/3] w-full max-w-[220px] rounded-lg object-cover shadow-xl" />
              </Link>
              <div className="flex min-w-0 flex-col justify-center py-1">
                <span className="label text-ink-soft">Most recent</span>
                <Link to="/book/$slug" params={{ slug: featured.slug }} className="mt-3 block min-w-0">
                  <h3 className="break-words font-display text-2xl font-semibold leading-tight xl:text-3xl">{featured.title}</h3>
                </Link>
                <p className="mt-2 truncate text-sm text-ink-soft">{featured.author || "Unknown author"}</p>
                <div className="mt-7 h-2 overflow-hidden rounded-full bg-ink/10">
                  <div className="h-full rounded-full bg-tint transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0, featured.progress || 0))}%` }} />
                </div>
                <div className="mt-2 flex justify-between gap-3 text-xs text-ink-soft">
                  <span className="truncate">Chapter {featured.current_chapter} of {featured.chapter_count ?? 0}</span>
                  <span>{Math.min(100, Math.max(0, featured.progress || 0))}%</span>
                </div>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Button asChild>
                    <Link to="/read/$slug" params={{ slug: featured.slug }}>Continue <ArrowRight aria-hidden /></Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/book/$slug" params={{ slug: featured.slug }}>Details</Link>
                  </Button>
                </div>
              </div>
            </article>
          )}
          {companions.length > 0 && (
            <div className="flex min-w-0 flex-col justify-center">
              <p className="label mb-3 text-ink-soft">Also on your mind</p>
              <div className="divide-y divide-line border-y border-line">
                {companions.map((book, i) => {
                  const progress = Math.min(100, Math.max(0, Number.isFinite(book.progress) ? book.progress : 0));
                  return (
                    <Link key={book.slug} to="/read/$slug" params={{ slug: book.slug }} className="group grid min-w-0 grid-cols-[68px_minmax(0,1fr)_auto] items-center gap-4 py-4 transition-colors hover:bg-paper-deep/40">
                      <BookCover book={book} className="aspect-[2/3] w-[68px] rounded-md object-cover" />
                      <span className="min-w-0">
                        <span className="label block text-ink-soft">{i === 0 ? "Before that" : "Earlier"}</span>
                        <span className="mt-1 block line-clamp-2 font-display text-lg font-medium leading-tight group-hover:text-tint">{book.title}</span>
                        <span className="mt-1 block truncate text-xs text-ink-soft">Chapter {book.current_chapter} · {progress}% read</span>
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-ink-soft transition-transform group-hover:translate-x-1 group-hover:text-tint" aria-hidden />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div
        ref={track}
        className="flex snap-x snap-mandatory items-center gap-4 overflow-x-auto px-[calc(50%-6.5rem)] pb-6 pt-2 [scrollbar-width:none] sm:px-[calc(50%-8rem)] [&::-webkit-scrollbar]:hidden lg:hidden"
      >
        {books.map((book, i) => (
          <button
            key={book.slug}
            type="button"
            onClick={() => go(i)}
            aria-label={`Show ${book.title}`}
            className={`w-52 shrink-0 snap-center transition-all duration-300 motion-reduce:transition-none sm:w-64 ${i === active ? "scale-100 opacity-100" : "scale-[0.82] opacity-60"}`}
          >
            <BookCover book={book} className="aspect-[2/3] w-full rounded-2xl object-cover shadow-[0_24px_50px_-18px_color-mix(in_oklab,var(--ink)_60%,transparent)]" />
          </button>
        ))}
      </div>
      {books.length > 1 && (
        <div className="flex justify-center gap-2 lg:hidden" role="tablist">
          {books.map((book, i) => (
            <button key={book.slug} onClick={() => go(i)} aria-label={`Book ${i + 1}`} className={`size-2 rounded-full transition-colors ${i === active ? "bg-tint" : "bg-line"}`} />
          ))}
        </div>
      )}

      <div className="px-5 sm:px-8 lg:hidden">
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
