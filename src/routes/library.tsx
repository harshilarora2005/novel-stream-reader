import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  BookOpen,
  Highlighter,
  Link2,
  Loader2,
  LogOut,
  NotebookPen,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { listBooks, previewSourceUrl, type BookRow } from "@/lib/books.functions";
import { importBookFile } from "@/lib/uploads.functions";
import { fileToBase64 } from "@/lib/file-base64";
import { runResumableImport } from "@/lib/stream-fetch";
import type { FetchLogLine } from "@/lib/fetch-log";
import { supabase } from "@/integrations/supabase/client";
import { CoverPlate } from "@/components/CoverPlate";
import { FetchLog } from "@/components/FetchLog";
import { ReadingStats } from "@/components/ReadingStats";

import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/library")({
  head: () => ({
    meta: [
      { title: "Your library — Marginal" },
      {
        name: "description",
        content:
          "Paste a novel link and Marginal builds a clean library: extracted chapters, editable covers and titles, progress that follows you.",
      },
      { property: "og:title", content: "Your library — Marginal" },
      {
        property: "og:description",
        content: "A reading room, not a feed. Paste a link, keep the story.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: Library,
});

function seriesGroups(list: BookRow[]) {
  const map = new Map<string, BookRow[]>();
  for (const b of list) {
    if (!b.series) continue;
    map.set(b.series, [...(map.get(b.series) ?? []), b]);
  }
  return [...map.entries()].map(([name, volumes]) => ({ name, volumes }));
}

function Library() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [url, setUrl] = useState("");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "added" | "title" | "progress">("recent");
  const [liveLog, setLiveLog] = useState<FetchLogLine[]>([]);
  const [range, setRange] = useState({ from: "1", to: "" });
  const [engine, setEngine] = useState<"direct" | "dynamic">("direct");
  const [shelfTab, setShelfTab] = useState<"ongoing" | "completed">("ongoing");
  const [shelfFilter, setShelfFilter] = useState<string | null>(null);
  const fetchBooks = useServerFn(listBooks);
  const previewSource = useServerFn(previewSourceUrl);
  const uploadBook = useServerFn(importBookFile);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate({ to: "/", replace: true });
      else setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) navigate({ to: "/", replace: true });
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  // Instant library: show the last saved copy immediately, refresh quietly.
  useEffect(() => {
    if (queryClient.getQueryData(["books"])) return;
    try {
      const raw = localStorage.getItem("marginal:books");
      if (raw) {
        const { at, books } = JSON.parse(raw) as { at: number; books: BookRow[] };
        queryClient.setQueryData(["books"], books, { updatedAt: at });
      }
    } catch {
      /* ignore bad cache */
    }
  }, [queryClient]);

  const booksQuery = useQuery({
    queryKey: ["books"],
    queryFn: () => fetchBooks(),
    enabled: ready,
    staleTime: 5 * 60 * 1000,
    refetchOnMount: "always",
    gcTime: 30 * 60 * 1000,
  });

  useEffect(() => {
    if (!booksQuery.data || !booksQuery.dataUpdatedAt) return;
    try {
      localStorage.setItem(
        "marginal:books",
        JSON.stringify({ at: booksQuery.dataUpdatedAt, books: booksQuery.data }),
      );
    } catch {
      /* storage full */
    }
  }, [booksQuery.data, booksQuery.dataUpdatedAt]);

  const previewer = useMutation({
    mutationFn: (link: string) => previewSource({ data: { url: link, engine } }),
    onSuccess: (data) => setRange({ from: "1", to: String(data.total || "") }),
  });

  const importer = useMutation({
    mutationFn: (input: { url: string; from?: number; to?: number }) => {
      setLiveLog([]);
      return runResumableImport(
        { action: "import", engine, ...input },
        (line) => setLiveLog((lines) => [...lines, line]),
      );
    },
    onSuccess: async () => {
      setUrl("");
      previewer.reset();
      await queryClient.invalidateQueries({ queryKey: ["books"] });
    },
  });

  const uploader = useMutation({
    mutationFn: async (file: File) => {
      const base64 = await fileToBase64(file);
      return uploadBook({ data: { name: file.name, base64 } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["books"] });
    },
  });

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  if (!ready) return <main className="min-h-screen bg-paper" />;

  const books = booksQuery.data ?? [];
  // Anything you've opened belongs here, newest first — even a book you just
  // started or one you've finished but might revisit.
  const inProgress = books
    .filter((b) => b.last_read_at !== null || b.current_chapter > 0)
    .sort((a, b) => (b.last_read_at ?? "").localeCompare(a.last_read_at ?? ""))
    .slice(0, 2);
  const normalizedQuery = libraryQuery.trim().toLocaleLowerCase();
  const isDone = (b: BookRow) => b.progress >= 100 || b.status === "finished";
  const completedCount = books.filter(isDone).length;
  const upNext = books.filter((b) => b.queue_pos != null).sort((a, b) => (a.queue_pos ?? 0) - (b.queue_pos ?? 0));
  const allShelves = [...new Set(books.flatMap((b) => b.shelves ?? []))].sort();
  const visibleBooks = books
    .filter((book) => (shelfTab === "completed" ? isDone(book) : !isDone(book)))
    .filter((book) => !shelfFilter || (book.shelves ?? []).includes(shelfFilter))
    .filter((book) => {
      if (!normalizedQuery) return true;
      return [book.title, book.author, book.series, book.volume]
        .filter(Boolean)
        .some((value) => value?.toLocaleLowerCase().includes(normalizedQuery));
    })
    .sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "progress") return b.progress - a.progress;
      if (sortBy === "added") return b.created_at.localeCompare(a.created_at);
      return (b.last_read_at ?? b.created_at).localeCompare(a.last_read_at ?? a.created_at);
    });
  const series = seriesGroups(visibleBooks);

  const safeProgress = (progress: number) =>
    Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0;

  return (
    <main className="min-h-screen bg-paper pb-20 font-body text-ink md:pb-0">
      <section className="mx-auto max-w-[960px] px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-8 sm:pt-12">
        <div className="animate-fade-up">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line pb-5">
            <p className="min-w-0 truncate font-display text-2xl font-semibold text-ink">Marginal.</p>
            <button
              type="button"
              onClick={() => {
                try { localStorage.removeItem("marginal:books"); } catch { /* ignore */ }
                void booksQuery.refetch();
              }}
              aria-label="Reload library"
              title="Reload library"
              className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-ink-soft transition-colors hover:border-inkline hover:text-ink"
            >
              <RefreshCw className={`size-4 ${booksQuery.isFetching ? "animate-spin" : ""}`} />
            </button>
            <div className="hidden shrink-0 items-center gap-2 md:flex">
              <Link
                to="/highlights"
                className="rounded-full border border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:border-inkline hover:text-ink"
              >
                Marks
              </Link>
              <Link
                to="/notes"
                className="rounded-full border border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:border-inkline hover:text-ink"
              >
                Notes
              </Link>
              <ThemeToggle />

              <button
                onClick={signOut}
                className="rounded-full border border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:border-inkline hover:text-ink"
              >
                Sign out
              </button>
            </div>
            <div className="md:hidden">
              <ThemeToggle />
            </div>
          </div>
          <div className="min-w-0">
            <h1 className="mt-10 max-w-[13ch] text-balance font-display text-[42px] font-medium leading-[0.98] sm:mt-12 sm:text-5xl md:text-6xl">
              A reading room, not a feed.
            </h1>
            <p className="mt-5 max-w-[36ch] text-pretty text-[15px] leading-7 text-ink-soft sm:text-base">
              Marginal strips the noise, leaving only the story—set like a well-worn paperback.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = url.trim();
            if (v) importer.mutate({ url: v });
          }}
          className="mt-9 grid animate-fade-up grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border border-line bg-paper-deep p-2 [animation-delay:120ms] sm:mt-10 sm:gap-3 sm:px-4 sm:py-3"
        >
          <div className="flex min-w-0 items-center gap-3 pl-3 sm:pl-1">
            <Link2 aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={importer.isPending}
              className="min-w-0 flex-1 bg-transparent py-2 text-[14px] outline-none placeholder:text-ink-soft/60 sm:text-[15px]"
              placeholder="Paste a novel link…"
            />
          </div>
          <span className="hidden font-mono text-[10px] tracking-[0.2em] text-inkline md:block">
            LINK
          </span>
          <button
            disabled={importer.isPending}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-paper transition-colors hover:bg-ink/80 disabled:opacity-60"
          >
            {importer.isPending && <Loader2 className="size-4 animate-spin" />}
            {importer.isPending ? "Reading…" : "Add"}
          </button>
        </form>
        <div className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 sm:flex sm:flex-wrap">
          <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-soft">Extractor</span>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-paper-deep p-1">
            {([["direct", "Normal"], ["dynamic", "Dynamic"]] as const).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={engine === value ? "secondary" : "ghost"}
                onClick={() => setEngine(value)}
                 className="h-8 rounded-lg px-4"
              >
                {label}
              </Button>
            ))}
          </div>
          <span className="col-span-2 text-[11px] text-ink-soft sm:col-span-1">
            {engine === "direct"
              ? "Fast and free. Use this first."
              : "Renders the page elsewhere — slower, for sites that block us."}
          </span>
        </div>
        {importer.isPending && (
          <p className="mt-2 font-mono text-[11px] text-ink-soft">
            Saving every 20 chapters and continuing automatically — no chapter limit.
          </p>
        )}
        {importer.isError && (
          <p className="mt-2 text-sm text-destructive">
            {(importer.error as Error).message || "That link couldn't be read."}
          </p>
        )}

        <div className="mt-6 min-w-0 rounded-2xl border border-dashed border-line bg-paper-deep/30 p-5 transition-colors hover:bg-paper-deep/50 sm:p-6">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border border-line bg-paper-deep">
              <Upload aria-hidden="true" className="size-4 text-tint" />
            </span>
            <p className="min-w-0 self-center text-sm leading-6 text-ink-soft">
              No link? Add a book from a file — EPUB, PDF, TXT or Markdown.
            </p>
            <label className="col-start-2 shrink-0 justify-self-start">
              <input
                type="file"
                accept=".epub,.pdf,.txt,.md,.markdown"
                className="sr-only"
                disabled={uploader.isPending}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) uploader.mutate(file);
                }}
              />
              <span className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border border-line px-4 py-2 text-sm transition-colors hover:border-inkline hover:bg-paper-deep">
                {uploader.isPending && <Loader2 className="size-4 animate-spin" />}
                {uploader.isPending ? "Reading the file…" : "Choose a file"}
              </span>
            </label>
          </div>
          {uploader.isError && (
            <p className="mt-2 text-xs text-destructive">
              {(uploader.error as Error).message || "That file couldn't be read."}
            </p>
          )}
          {uploader.data && (
            <Button asChild size="sm" className="mt-3 grid h-auto min-h-10 w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-3 whitespace-normal py-3 text-left">
              <Link to="/book/$slug" params={{ slug: uploader.data.slug }}>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block">Open {uploader.data.title || "the new book"}</span>
                  <span className="mt-1 block text-xs font-normal">{uploader.data.chapters} chapters</span>
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!url.trim() || previewer.isPending || importer.isPending}
            onClick={() => previewer.mutate(url.trim())}
          >
            {previewer.isPending && <Loader2 className="size-3 animate-spin" />}
            Check the link first
          </Button>
          {previewer.isError && (
            <span className="text-xs text-destructive">That link couldn't be opened.</span>
          )}
        </div>
        {previewer.data && (
          <div className="mt-3 rounded-xl border border-line bg-paper-deep/50 p-3">
            {previewer.data.mode === "index" ? (
              <>
                <p className="min-w-0 break-words text-sm">
                  Contents page for <span className="font-semibold">{previewer.data.title || "this book"}</span> ·{" "}
                  {previewer.data.total} chapter links found
                </p>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="text-xs text-ink-soft">
                    From
                    <Input
                      type="number"
                      min={1}
                      value={range.from}
                      onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                      className="mt-1 h-9 w-20"
                    />
                  </label>
                  <label className="text-xs text-ink-soft">
                    To
                    <Input
                      type="number"
                      min={1}
                      value={range.to}
                      onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                      className="mt-1 h-9 w-20"
                    />
                  </label>
                  <Button
                    size="sm"
                    disabled={importer.isPending}
                    onClick={() =>
                      importer.mutate({
                        url: url.trim(),
                        from: Math.max(1, Number(range.from) || 1),
                        to: Number(range.to) || previewer.data.total,
                      })
                    }
                  >
                    Import these chapters
                  </Button>
                </div>
              </>
            ) : (
              <p className="min-w-0 break-words text-sm">
                Single chapter page · “{previewer.data.title || "untitled"}”. Add will follow the
                “next chapter” links from here.
              </p>
            )}
          </div>
        )}
        <FetchLog lines={liveLog} title="Import log" />
        {importer.data && (
          <Button asChild size="sm" className="mt-3 grid h-auto min-h-10 max-w-full grid-cols-[minmax(0,1fr)_auto] gap-3 whitespace-normal py-3 text-left">
            <Link to="/book/$slug" params={{ slug: importer.data.slug }}>
              <span className="min-w-0 [overflow-wrap:anywhere]">Open the new book · {importer.data.chapters} chapters</span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        )}


      </section>

      <section className="mx-auto max-w-[960px] px-5 py-10 sm:px-8 sm:py-12">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-t border-line pt-5">
          <h2 className="min-w-0 truncate font-mono text-[10px] font-semibold uppercase tracking-[0.25em] text-ink-soft">Continue reading</h2>
          <span className="shrink-0 font-mono text-[10px] text-ink-soft sm:text-[11px]">
            {books.filter((b) => b.last_read_at !== null || b.current_chapter > 0).length} in progress
          </span>
        </div>
        {inProgress.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-line px-5 py-10 text-center text-sm text-ink-soft">
            Nothing on the go yet. Paste a link above and your first book lands here.
          </p>
        ) : (
          <div className="mt-5 min-w-0 space-y-3">
            {inProgress[0] && (
              <article className="animate-fade-up overflow-hidden rounded-2xl border border-line bg-paper-deep/60 p-5 transition-colors hover:border-inkline sm:p-6">
                <div className="flex min-w-0 items-start gap-4">
                  {inProgress[0].cover_url ? (
                    <img src={inProgress[0].cover_url} alt={`Cover of ${inProgress[0].title}`} className="h-24 w-16 shrink-0 -rotate-2 rounded-lg object-cover shadow-lg transition-transform hover:rotate-0" />
                  ) : (
                    <CoverPlate className="h-24 w-16 shrink-0 -rotate-2 rounded-lg shadow-lg" />
                  )}
                  <div className="min-w-0 flex-1">
                    <Link to="/book/$slug" params={{ slug: inProgress[0].slug }} className="block">
                      <h3 className="line-clamp-2 font-display text-xl font-medium leading-tight transition-colors hover:text-tint sm:text-2xl">{inProgress[0].title}</h3>
                    </Link>
                      <p className="mt-1 truncate text-xs text-ink-soft">{inProgress[0].author || "Unknown author"} · {inProgress[0].chapter_count ?? 0} chapters</p>
                    <div className="mt-4 h-1 overflow-hidden rounded-full bg-ink/10">
                      <div className="h-full rounded-full bg-pencil transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${safeProgress(inProgress[0].progress)}%` }} />
                    </div>
                    <div className="mt-2 flex min-w-0 justify-between gap-3 font-mono text-[10px] text-ink-soft">
                      <span className="truncate">Ch. {inProgress[0].current_chapter} · {inProgress[0].progress}%</span>
                      <span className="shrink-0 text-tint">{inProgress[0].last_read_at ? new Date(inProgress[0].last_read_at).toLocaleDateString() : "New"}</span>
                    </div>
                  </div>
                </div>
                <Button asChild className="mt-5 w-full rounded-xl">
                  <Link to="/read/$slug" params={{ slug: inProgress[0].slug }}>
                    Resume reading <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              </article>
            )}
            {inProgress[1] && (
              <Link to="/read/$slug" params={{ slug: inProgress[1].slug }} className="grid min-w-0 animate-fade-up grid-cols-[48px_minmax(0,1fr)] items-center gap-4 overflow-hidden rounded-2xl border border-line bg-paper-deep/30 p-4 transition-colors hover:border-inkline sm:grid-cols-[48px_minmax(0,1fr)_auto] [animation-delay:80ms]">
                {inProgress[1].cover_url ? (
                  <img src={inProgress[1].cover_url} alt={`Cover of ${inProgress[1].title}`} className="h-14 w-10 rounded object-cover" />
                ) : (
                  <CoverPlate className="h-14 w-10 rounded" />
                )}
                <div className="min-w-0">
                  <h3 className="truncate font-display text-base">{inProgress[1].title}</h3>
                   <p className="truncate text-xs text-ink-soft">{inProgress[1].author || "Unknown author"} · {inProgress[1].chapter_count ?? 0} chapters</p>
                  <div className="mt-2 h-0.5 overflow-hidden rounded-full bg-ink/10">
                    <div className="h-full bg-pencil" style={{ width: `${safeProgress(inProgress[1].progress)}%` }} />
                  </div>
                </div>
                <div className="col-start-2 max-w-24 text-left font-mono text-[9px] text-ink-soft sm:col-start-auto sm:text-right sm:text-[10px]">
                  <p>Ch. {inProgress[1].current_chapter} · {inProgress[1].progress}%</p>
                  <p className="mt-1 text-tint">{inProgress[1].last_read_at ? new Date(inProgress[1].last_read_at).toLocaleDateString() : "New"}</p>
                </div>
              </Link>
            )}
            <a href="#shelf" className="flex items-center justify-center gap-2 py-2 font-mono text-[10px] uppercase text-ink-soft transition-colors hover:text-ink">
              View full library <ArrowRight className="size-3" aria-hidden="true" />
            </a>
          </div>
        )}
      </section>

      {books.length > 0 && <ReadingStats finished={completedCount} />}

      {upNext.length > 0 && (
        <section className="mx-auto max-w-[960px] px-5 py-6 sm:px-8">
          <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.25em] text-ink-soft">Up next · {upNext.length}</h2>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
            {upNext.map((b, i) => (
              <Link key={b.slug} to="/read/$slug" params={{ slug: b.slug }} className="w-24 shrink-0">
                <div className="relative">
                  {b.cover_url ? <img src={b.cover_url} alt="" loading="lazy" className="aspect-[3/4] w-24 rounded-lg object-cover shadow-md" /> : <CoverPlate className="aspect-[3/4] w-24 rounded-lg" />}
                  <span className="absolute -left-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-tint font-mono text-[10px] text-paper shadow">{i + 1}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs leading-tight">{b.title}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section id="shelf" className="mx-auto max-w-[960px] scroll-mt-6 border-t border-line px-5 py-10 sm:px-8 sm:py-12">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
          <h2 className="min-w-0 font-mono text-[10px] font-semibold uppercase tracking-[0.25em] text-ink-soft">The library</h2>
          <span className="shrink-0 font-mono text-[10px] text-ink-soft">{books.length} books</span>
        </div>

        {books.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <div className="flex rounded-full border border-line p-0.5 text-xs">
              {([["ongoing", `Ongoing · ${books.length - completedCount}`], ["completed", `Completed · ${completedCount}`]] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => setShelfTab(v)} className={`rounded-full px-3 py-1.5 transition-colors ${shelfTab === v ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}>{l}</button>
              ))}
            </div>
            {allShelves.map((sh) => (
              <button key={sh} type="button" onClick={() => setShelfFilter(shelfFilter === sh ? null : sh)} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${shelfFilter === sh ? "border-tint bg-tint/15 text-tint" : "border-line text-ink-soft hover:text-ink"}`}>#{sh}</button>
            ))}
          </div>
        )}

        {books.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" aria-hidden="true" />
              <Input value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder="Search title, author, series…" aria-label="Search your library" className="h-11 bg-paper-deep/30 pl-10 pr-10" />
              {libraryQuery && (
                <Button type="button" variant="ghost" size="icon" onClick={() => setLibraryQuery("")} aria-label="Clear library search" className="absolute right-1 top-1 size-9">
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
            <select value={sortBy} onChange={(event) => setSortBy(event.target.value as typeof sortBy)} aria-label="Sort library" className="h-11 w-full rounded-md border border-input bg-paper px-3 text-sm text-ink outline-none focus:ring-1 focus:ring-ring">
              <option value="recent">Recently read</option>
              <option value="added">Recently added</option>
              <option value="title">Title A–Z</option>
              <option value="progress">Reading progress</option>
            </select>
          </div>
        )}

        {booksQuery.isLoading ? (
          <p className="mt-5 text-center font-mono text-[11px] text-ink-soft">Loading your shelf…</p>
        ) : books.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-line px-5 py-10 text-center text-sm text-ink-soft">
            Your shelf is empty. Everything you add lives here — grouped by series, sorted by you.
          </p>
        ) : visibleBooks.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-line px-5 py-10 text-center">
            <p className="text-sm text-ink-soft">{libraryQuery.trim() ? <>No books match “{libraryQuery.trim()}”.</> : shelfTab === "completed" ? "Nothing finished yet — books at 100% land here." : "No books here."}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLibraryQuery("")} className="mt-3">Clear search</Button>
          </div>
        ) : (
          <>
            {series.map((s) => (
              <div key={s.name} className="mt-6">
                <p className="font-mono text-[11px] text-ink-soft">
                  Series · {s.name} — {s.volumes.length} volumes
                </p>
              </div>
            ))}
            <div className="mt-4 grid gap-4 sm:mt-3 sm:grid-cols-3">
              {visibleBooks.map((b, i) => (
                <Link
                  key={b.slug}
                  to="/book/$slug"
                  params={{ slug: b.slug }}
                   className="grid animate-fade-up grid-cols-[76px_minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-4 transition-colors hover:bg-paper-deep/30 sm:block sm:rounded-xl sm:border sm:bg-paper-deep/30 sm:p-3 sm:hover:border-inkline"
                  style={{ animationDelay: `${180 + i * 70}ms` }}
                >
                  {b.cover_url ? (
                    <img
                      src={b.cover_url}
                      alt={`Cover of ${b.title}`}
                      loading="lazy"
                      className="aspect-[3/4] w-[76px] rounded-lg object-cover shadow-md sm:w-full"
                    />
                  ) : (
                    <CoverPlate className="aspect-[3/4] w-[76px] rounded-lg sm:w-full" />
                  )}
                  <div className="min-w-0 self-center sm:mt-3">
                    <p className="line-clamp-2 text-pretty font-display text-lg font-medium leading-tight sm:text-base">{b.title}</p>
                    <p className="mt-1 truncate text-xs text-ink-soft">
                      {b.volume ? `${b.volume} · ` : ""}
                      {b.series ?? b.author} · {b.chapter_count ?? 0} chapters
                    </p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full bg-tint" style={{ width: `${safeProgress(b.progress)}%` }} /></div>
                      {b.rating > 0 && <span className="font-mono text-[10px] text-pencil">{"★".repeat(Math.floor(b.rating))}{b.rating % 1 ? "½" : ""}</span>}
                    </div>
                  </div>
                  <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-ink-soft sm:hidden" />
                </Link>
              ))}
            </div>
          </>
        )}
      </section>

      <footer className="mx-auto max-w-[960px] border-t border-line px-6 py-8 font-mono text-[10px] text-ink-soft">
        Marginal · paste a link, keep the story
      </footer>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-paper/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur md:hidden" aria-label="Library navigation">
        <a href="#shelf" className="flex min-w-0 flex-col items-center gap-1 py-1 text-ink">
          <BookOpen aria-hidden="true" className="size-4" />
          <span className="font-mono text-[9px] uppercase tracking-[0.08em]">Library</span>
        </a>
        <Link to="/highlights" className="flex min-w-0 flex-col items-center gap-1 py-1 text-ink-soft">
          <Highlighter aria-hidden="true" className="size-4" />
          <span className="font-mono text-[9px] uppercase tracking-[0.08em]">Marks</span>
        </Link>
        <Link to="/notes" className="flex min-w-0 flex-col items-center gap-1 py-1 text-ink-soft">
          <NotebookPen aria-hidden="true" className="size-4" />
          <span className="font-mono text-[9px] uppercase tracking-[0.08em]">Notes</span>
        </Link>
        <button onClick={signOut} className="flex min-w-0 flex-col items-center gap-1 py-1 text-ink-soft">
          <LogOut aria-hidden="true" className="size-4" />
          <span className="font-mono text-[9px] uppercase tracking-[0.08em]">Sign out</span>
        </button>
      </nav>
    </main>
  );
}
