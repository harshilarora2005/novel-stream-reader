import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownUp,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Download,
  FileText,
  GripVertical,
  Loader2,
  Plus,
  Upload,
  X,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Star,
  ListPlus,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { coverFromFile } from "@/lib/cover-image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getBook,
  updateBookMeta,
  updateChapterMeta,
  deleteChapter,
  deleteBook,
  getBookForExport,
  moveChapter,
  renumberChapters,
  renameChaptersByNumber,
  deleteChapters,
  updateChaptersRead,
  type BookRow,
  type ChapterRow as ChapterData,
} from "@/lib/books.functions";
import { addTypedChapter } from "@/lib/uploads.functions";
import { runResumableMore, runStreamed } from "@/lib/stream-fetch";
import type { FetchLogLine } from "@/lib/fetch-log";
import { exportEpub, exportMarkdown, exportPdf, exportText } from "@/lib/export";
import { supabase } from "@/integrations/supabase/client";
import { SaveOffline } from "@/components/SaveOffline";
import { CoverPlate } from "@/components/CoverPlate";
import { FetchLog } from "@/components/FetchLog";


import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/book/$slug")({
  head: () => ({
    meta: [
      { title: "Manage your book — Marginal" },
      { name: "description", content: "Edit book details, organize chapters, and continue reading in Marginal." },
      { property: "og:title", content: "Manage your book — Marginal" },
      { property: "og:description", content: "A focused reading desk for your book and chapters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: BookDetail,
});

type DetailsDraft = {
  title: string;
  author: string;
  series: string;
  volume: string;
  cover: string;
  tags: string;
  description: string;
  rating: number;
  status: string;
  shelves: string;
};

function BookDetail() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busyExport, setBusyExport] = useState<string | null>(null);
  const [chapterUrl, setChapterUrl] = useState("");
  const [liveLog, setLiveLog] = useState<FetchLogLine[]>([]);
  const [search, setSearch] = useState("");
  const [engine, setEngine] = useState<"direct" | "dynamic">("direct");
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [draft, setDraft] = useState<DetailsDraft | null>(null);
  const [savedDraft, setSavedDraft] = useState<DetailsDraft | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [confirmMaintenance, setConfirmMaintenance] = useState<"renumber" | "rename" | null>(null);
  const renameAll = useServerFn(renameChaptersByNumber);
  const dropMany = useServerFn(deleteChapters);
  const markMany = useServerFn(updateChaptersRead);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");


  const fetchBook = useServerFn(getBook);
  const saveMeta = useServerFn(updateBookMeta);
  const saveChapter = useServerFn(updateChapterMeta);
  const dropChapter = useServerFn(deleteChapter);
  const dropBook = useServerFn(deleteBook);
  const fetchExport = useServerFn(getBookForExport);
  const shiftChapter = useServerFn(moveChapter);
  const saveTyped = useServerFn(addTypedChapter);
  const fixNumbering = useServerFn(renumberChapters);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate({ to: "/", replace: true });
      else setReady(true);
    });
  }, [navigate]);

  const q = useQuery({
    queryKey: ["book", slug],
    queryFn: () => fetchBook({ data: { slug } }),
    enabled: ready,
    // A saved "not found" must never stick — a book with this name may have been re-added.
    staleTime: (query) => (query.state.data ? 60_000 : 0),
    refetchOnMount: (query) => (query.state.data ? true : "always"),
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!q.data?.book) return;
    const b = q.data.book;
    const next = {
      title: b.title,
      author: b.author,
      series: b.series ?? "",
      volume: b.volume ?? "",
      cover: b.cover_url ?? "",
      tags: b.tags.join(", "),
      description: b.description ?? "",
      rating: b.rating ?? 0,
      status: b.status ?? "reading",
      shelves: (b.shelves ?? []).join(", "),
    };
    setDraft(next);
    setSavedDraft(next);
  }, [q.dataUpdatedAt, slug]);

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["book", slug] }),
      qc.invalidateQueries({ queryKey: ["books"] }),
    ]);
  };
  const refresh = () => qc.invalidateQueries({ queryKey: ["book", slug] });
  // Chapter text is saved by position, so any delete/move/renumber must drop those saved copies.
  const refreshNumbering = async () => {
    const id = q.data?.book.id;
    if (id) qc.removeQueries({ queryKey: ["chapter", id] });
    await refreshAll();
  };
  const coverInput = useRef<HTMLInputElement>(null);
  const [coverError, setCoverError] = useState<string | null>(null);
  const detailsChanged = JSON.stringify(draft) !== JSON.stringify(savedDraft);

  const queueMutation = useMutation({
    mutationFn: (on: boolean) => saveMeta({ data: { slug, patch: { queue_pos: on ? Math.floor(Date.now() / 1000) : null } } }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["book", slug] }), qc.invalidateQueries({ queryKey: ["books"] })]),
  });
  const metaMutation = useMutation({
    mutationFn: (next: DetailsDraft) =>
      saveMeta({
        data: {
          slug,
          patch: {
            title: next.title.trim() || "Untitled",
            author: next.author.trim(),
            series: next.series.trim() || null,
            volume: next.volume.trim() || null,
            cover_url: next.cover.trim() || null,
            tags: next.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
            description: next.description.trim(),
            rating: next.rating,
            status: next.status as "reading" | "finished" | "dropped" | "planned",
            shelves: next.shelves.split(",").map((x) => x.trim()).filter(Boolean),
          },
        },
      }),
    onSuccess: async (_, next) => {
      setSavedDraft(next);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["book", slug] }),
        qc.invalidateQueries({ queryKey: ["books"] }),
      ]);
    },
  });

  const chapterMutation = useMutation({
    mutationFn: (v: { id: string; title?: string; read?: boolean }) => saveChapter({ data: v }),
    onMutate: async (change) => {
      if (change.read === undefined) return;
      await qc.cancelQueries({ queryKey: ["book", slug] });
      const previous = qc.getQueryData<{ book: BookRow; chapters: ChapterData[] }>(["book", slug]);
      qc.setQueryData<{ book: BookRow; chapters: ChapterData[] }>(["book", slug], (current) => {
        if (!current) return current;
        const nextChapters = current.chapters.map((chapter) => chapter.id === change.id ? { ...chapter, read: change.read as boolean } : chapter);
        const readCount = nextChapters.filter((chapter) => chapter.read).length;
        return { ...current, book: { ...current.book, progress: nextChapters.length ? Math.round((readCount / nextChapters.length) * 100) : 0 }, chapters: nextChapters };
      });
      return { previous };
    },
    onError: (_error, change, context) => {
      if (change.read !== undefined && context?.previous) qc.setQueryData(["book", slug], context.previous);
    },
    onSettled: async () => { await refreshAll(); },
  });
  const removeChapterMutation = useMutation({
    mutationFn: (id: string) => dropChapter({ data: { id } }),
    onSuccess: refreshNumbering,
  });
  const addChapterMutation = useMutation({
    mutationFn: (url: string) => {
      setLiveLog([]);
      return runStreamed<{ added: number; title: string; next: boolean }>(
        { action: "chapter", slug, url, engine },
        (line) => setLiveLog((lines) => [...lines, line]),
      );
    },
    onSuccess: async () => { setChapterUrl(""); await refreshAll(); },
  });
  const moreMutation = useMutation({
    mutationFn: () => {
      setLiveLog([]);
      return runResumableMore(
        slug,
        (line) => setLiveLog((lines) => [...lines, line]),
        engine,
      );
    },
    onSuccess: refreshAll,
  });
  const reextractMutation = useMutation({
    mutationFn: (id: string) => {
      setLiveLog([]);
      return runStreamed<{ words: number; before: number; flagged: boolean }>(
        { action: "reextract", id, engine },
        (line) => setLiveLog((lines) => [...lines, line]),
      );
    },
    onSuccess: refresh,
  });
  const typedMutation = useMutation({
    mutationFn: (v: { title: string; text: string }) =>
      saveTyped({ data: v.title ? { slug, title: v.title, text: v.text } : { slug, text: v.text } }),
    onSuccess: async () => {
      setPasteTitle("");
      setPasteText("");
      await refreshAll();
    },
  });
  const moveMutation = useMutation({
    mutationFn: (v: { id: string; target: number }) => shiftChapter({ data: v }),
    onSuccess: refreshNumbering,
  });
  const sortMutation = useMutation({
    mutationFn: () => fixNumbering({ data: { slug } }),
    onSuccess: async () => { setConfirmMaintenance(null); await refreshNumbering(); },
  });

  const renameMutation = useMutation({
    mutationFn: () => renameAll({ data: { slug } }),
    onSuccess: async () => { setConfirmMaintenance(null); await refreshAll(); },
  });
  const bulkDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => dropMany({ data: { slug, ids } }),
    onSuccess: async () => { setSelected(new Set()); setConfirmBulk(false); await refreshNumbering(); },
  });
  const bulkReadMutation = useMutation({
    mutationFn: (value: boolean) => markMany({ data: { slug, ids: [...selected], read: value } }),
    onMutate: async (value) => {
      await qc.cancelQueries({ queryKey: ["book", slug] });
      const previous = qc.getQueryData<{ book: BookRow; chapters: ChapterData[] }>(["book", slug]);
      qc.setQueryData<{ book: BookRow; chapters: ChapterData[] }>(["book", slug], (current) => {
        if (!current) return current;
        const nextChapters = current.chapters.map((chapter) => selected.has(chapter.id) ? { ...chapter, read: value } : chapter);
        const nextReadCount = nextChapters.filter((chapter) => chapter.read).length;
        return { ...current, book: { ...current.book, progress: nextChapters.length ? Math.round((nextReadCount / nextChapters.length) * 100) : 0 }, chapters: nextChapters };
      });
      return { previous };
    },
    onError: (_error, _value, context) => { if (context?.previous) qc.setQueryData(["book", slug], context.previous); },
    onSuccess: () => setSelected(new Set()),
    onSettled: async () => { await refreshAll(); },
  });

  const removeBookMutation = useMutation({
    mutationFn: () => dropBook({ data: { slug } }),
    onSuccess: async () => {
      // Drop the book everywhere right away: live cache, saved library copy, and its own page.
      qc.setQueryData<BookRow[]>(["books"], (old) => old?.filter((b) => b.slug !== slug));
      qc.removeQueries({ queryKey: ["book", slug] });
      try {
        const raw = localStorage.getItem("marginal:books");
        if (raw) {
          const saved = JSON.parse(raw) as { at: number; books: BookRow[] };
          localStorage.setItem("marginal:books", JSON.stringify({ ...saved, books: saved.books.filter((b) => b.slug !== slug) }));
        }
      } catch { /* ignore */ }
      void qc.invalidateQueries({ queryKey: ["books"] });
      navigate({ to: "/library" });
    },
  });

  async function runExport(kind: "EPUB" | "PDF" | "Markdown" | "Text") {
    setBusyExport(kind);
    try {
      const { book: b, chapters: cs } = await fetchExport({ data: { slug } });
      const payload = { ...b, cover_url: b.cover_url };
      if (kind === "EPUB") await exportEpub(payload, cs);
      if (kind === "Markdown") exportMarkdown(payload, cs);
      if (kind === "Text") exportText(payload, cs);
      if (kind === "PDF") exportPdf(payload, cs);
    } finally { setBusyExport(null); }
  }

  if (!ready || q.isLoading || (!q.data && q.isFetching)) return <main className="min-h-screen bg-paper" />;
  if (!q.data || !draft) return <main className="grid min-h-screen place-items-center bg-paper px-5 text-center"><div><p className="font-display text-2xl">That book isn't on your shelf</p><Link to="/library" search={{ tab: "shelf" }} className="mt-4 inline-block text-sm text-ink-soft underline">Back to library</Link></div></main>;

  const { book, chapters } = q.data;
  const totalWords = chapters.reduce((sum, chapter) => sum + chapter.words, 0);
  const progress = Math.max(0, Math.min(100, book.progress || 0));
  const readCount = chapters.filter((chapter) => chapter.read).length;
  const currentChapter = Math.min(Math.max(book.current_chapter || 1, 1), Math.max(chapters.length, 1));
  const filteredChapters = chapters.filter((chapter) => {
    const statusMatches = filter === "all" || (filter === "read" ? chapter.read : !chapter.read);
    return statusMatches && chapter.title.toLowerCase().includes(search.trim().toLowerCase());
  });

  const PAGE_SIZE = 100;
  const pageCount = Math.max(1, Math.ceil(filteredChapters.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageChapters = filteredChapters.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const allPageSelected = pageChapters.length > 0 && pageChapters.every((c) => selected.has(c.id));
  const toggleSelect = (id: string) => setSelected((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const togglePage = () => setSelected((cur) => { const next = new Set(cur); pageChapters.forEach((c) => allPageSelected ? next.delete(c.id) : next.add(c.id)); return next; });
  const pager = pageCount > 1 && (
    <div className="flex items-center justify-between gap-2 py-3 text-xs text-ink-soft">
      <Button type="button" size="sm" variant="outline" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Previous</Button>
      <span>Page {safePage} of {pageCount} · {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredChapters.length)}</span>
      <Button type="button" size="sm" variant="outline" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Next</Button>
    </div>
  );

  const updateDraft = (key: keyof DetailsDraft, value: string) => setDraft((current) => current ? { ...current, [key]: value } : current);

  return (
    <main className="min-h-screen overflow-x-hidden bg-paper font-body text-ink lg:p-6">
      <div className="mx-auto min-h-screen w-full max-w-[1320px] overflow-hidden border-line bg-background lg:min-h-[calc(100vh-3rem)] lg:rounded-xl lg:border lg:shadow-[0_24px_70px_color-mix(in_oklab,var(--color-ink)_12%,transparent)]">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/library" search={{ tab: "shelf" }} className="flex min-w-0 items-center gap-2 text-xs font-bold text-ink-soft hover:text-ink"><ArrowLeft className="size-4 shrink-0" /> <span className="truncate">Back to library</span></Link>
          <ThemeToggle />
        </header>

        <div className="lg:grid lg:grid-cols-[minmax(300px,390px)_minmax(0,1fr)]">
          <aside className="relative overflow-hidden bg-ink text-paper lg:sticky lg:top-0 lg:h-[calc(100vh-3rem-57px)]">
            {book.cover_url && <img src={book.cover_url} alt="" aria-hidden="true" className="absolute inset-0 size-full scale-125 object-cover opacity-15 blur-3xl" />}
            <div className="relative grid gap-5 p-5 sm:grid-cols-[160px_minmax(0,1fr)] sm:items-center sm:p-8 lg:flex lg:h-full lg:flex-col lg:items-stretch lg:overflow-y-auto lg:p-10">
              <div className="mx-auto w-32 shrink-0 sm:mx-0 sm:w-40 lg:mx-auto lg:w-48">
                {book.cover_url ? <img src={book.cover_url} alt={`Cover of ${book.title}`} className="aspect-[2/3] w-full rounded-md object-cover shadow-2xl" /> : <CoverPlate className="aspect-[2/3] w-full rounded-md" />}
              </div>
              <div className="min-w-0 text-center sm:text-left lg:text-center">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-paper/60">Now reading</p>
                <h1 className="mt-2 break-words font-display text-2xl font-semibold leading-tight sm:text-3xl">{book.title}</h1>
                <p className="mt-1 truncate text-sm text-paper/65">{book.author || "Unknown author"}</p>
                <div className="mt-5 border-t border-paper/15 pt-4">
                  <div className="flex items-end justify-between gap-3 text-left"><span className="text-xs font-bold uppercase text-paper/55">Progress</span><span className="font-display text-2xl">{Math.round(progress)}%</span></div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper/15"><div className="h-full rounded-full bg-pencil transition-[width]" style={{ width: `${progress}%` }} /></div>
                  <p className="mt-2 text-left text-xs text-paper/55">Chapter {currentChapter} of {chapters.length} · {readCount} read</p>
                </div>
                <Button asChild className="mt-5 h-11 w-full bg-pencil text-paper hover:bg-pencil/85"><Link to="/read/$slug" params={{ slug: book.slug }}><BookOpen />Continue reading</Link></Button>
                <SaveOffline bookId={book.id} numbers={chapters.map((c) => c.n)} />
              </div>
            </div>
          </aside>

          <section className="min-w-0 bg-paper px-4 py-6 sm:px-7 lg:max-h-[calc(100vh-3rem-57px)] lg:overflow-y-auto lg:px-10 lg:py-9">
            <section aria-labelledby="details-heading" className="rounded-[28px] border border-line bg-paper-deep/40 p-4 shadow-[0_1px_0_hsl(0_0%_100%/0.6)_inset] sm:p-6">
              <div className="flex items-start gap-4">
                <button type="button" onClick={() => coverInput.current?.click()} aria-label="Change cover" className="group relative h-28 w-20 shrink-0 -rotate-2 overflow-hidden rounded-lg border border-line bg-paper shadow-md transition-transform hover:rotate-0">
                  {draft.cover ? <img src={draft.cover} alt="" className="size-full object-cover" /> : <span className="grid size-full place-items-center px-2 text-center font-display text-[11px] italic text-ink-soft">{draft.title || "Untitled"}</span>}
                  <span className="absolute inset-x-0 bottom-0 bg-ink/60 py-1 text-center text-[10px] text-paper opacity-0 transition-opacity group-hover:opacity-100"><Upload className="mx-auto size-3" /></span>
                </button>
                <div className="min-w-0 flex-1">
                  <p className="label text-tint">✿ Book details</p>
                  <h2 id="details-heading" className="mt-1 truncate font-display text-2xl font-semibold sm:text-3xl">{draft.title || "Shape your edition"}</h2>
                  <p className="truncate text-sm italic text-ink-soft">by {draft.author || "someone lovely"}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="rounded-full bg-paper px-2.5 py-1 text-ink-soft">{totalWords.toLocaleString()} words</span>
                    <span className="rounded-full bg-paper px-2.5 py-1 text-ink-soft">{book.progress}% read</span>
                    {draft.series && <span className="rounded-full bg-paper px-2.5 py-1 text-ink-soft">{draft.series}{draft.volume ? ` · vol. ${draft.volume}` : ""}</span>}
                  </div>
                </div>
              </div>

              <form onSubmit={(event) => { event.preventDefault(); if (detailsChanged) metaMutation.mutate(draft); }} className="mt-6 grid min-w-0 gap-4 sm:grid-cols-2">
                <Field label="Title" className="sm:col-span-2"><Input className="rounded-xl bg-paper" value={draft.title} onChange={(e) => updateDraft("title", e.target.value)} /></Field>
                <Field label="Author" className="sm:col-span-2"><Input className="rounded-xl bg-paper" value={draft.author} onChange={(e) => updateDraft("author", e.target.value)} /></Field>
                <Field label="Series"><Input className="rounded-xl bg-paper" value={draft.series} onChange={(e) => updateDraft("series", e.target.value)} placeholder="—" /></Field>
                <Field label="Volume"><Input className="rounded-xl bg-paper" value={draft.volume} onChange={(e) => updateDraft("volume", e.target.value)} placeholder="—" /></Field>
                <Field label="Cover" className="sm:col-span-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Input className="min-w-0 flex-1 rounded-xl bg-paper" value={draft.cover.startsWith("data:") ? "Uploaded image" : draft.cover} readOnly={draft.cover.startsWith("data:")} onChange={(e) => updateDraft("cover", e.target.value)} placeholder="https://… or upload" />
                    <input ref={coverInput} type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; try { setCoverError(null); updateDraft("cover", await coverFromFile(f)); } catch (err) { setCoverError(err instanceof Error ? err.message : "Upload failed."); } }} />
                    <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => coverInput.current?.click()}><Upload />Upload</Button>
                    {draft.cover && <Button type="button" variant="ghost" size="sm" aria-label="Remove cover" onClick={() => updateDraft("cover", "")}><X /></Button>}
                  </div>
                  {coverError && <p className="mt-1 text-xs text-destructive">{coverError}</p>}
                </Field>
                <Field label="Tags" className="sm:col-span-2">
                  <Input className="rounded-xl bg-paper" value={draft.tags} onChange={(e) => updateDraft("tags", e.target.value)} placeholder="fantasy, ongoing" />
                  {draft.tags.trim() && <div className="mt-2 flex flex-wrap gap-1.5">{draft.tags.split(",").map((t) => t.trim()).filter(Boolean).map((t) => <span key={t} className="rounded-full border border-tint/30 bg-tint/10 px-2.5 py-0.5 text-[11px] text-tint">#{t}</span>)}</div>}
                </Field>
                <Field label="Description" className="sm:col-span-2">
                  <textarea value={draft.description} onChange={(e) => updateDraft("description", e.target.value)} rows={4} placeholder="A little summary, in your words…" className="w-full rounded-xl border border-input bg-paper px-3 py-2 text-sm leading-relaxed text-ink outline-none focus:ring-1 focus:ring-ring" />
                </Field>
                <Field label="Status" className="sm:col-span-2">
                  <div className="flex flex-wrap gap-1.5">
                    {([["reading", "Reading"], ["planned", "Plan to read"], ["finished", "Finished"], ["dropped", "Dropped"]] as const).map(([v, l]) => (
                      <button key={v} type="button" onClick={() => updateDraft("status", v)} className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${draft.status === v ? "border-tint bg-tint text-paper" : "border-line text-ink-soft hover:text-ink"}`}>{l}</button>
                    ))}
                  </div>
                </Field>
                <Field label="Your rating">
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                    {[1, 2, 3, 4, 5].map((n) => {
                      const fill = Math.min(Math.max(draft.rating - (n - 1), 0), 1);
                      return (
                        <button
                          key={n}
                          type="button"
                          aria-label={`${n} star${n > 1 ? "s" : ""} — tap left half for a half star`}
                          onClick={(e) => {
                            const half = e.nativeEvent.offsetX < e.currentTarget.offsetWidth / 2;
                            const v = n - (half ? 0.5 : 0);
                            setDraft({ ...draft, rating: draft.rating === v ? 0 : v });
                          }}
                          className="relative p-0.5"
                        >
                          <Star className="size-6 text-line transition-colors" />
                          <span className="absolute inset-0.5 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                            <Star className="size-6 fill-pencil text-pencil" />
                          </span>
                        </button>
                      );
                    })}
                    {draft.rating > 0 && <span className="ml-1 font-mono text-[11px] text-ink-soft">{draft.rating}</span>}
                  </div>
                </Field>
                <Field label="Shelves"><Input className="rounded-xl bg-paper" value={draft.shelves} onChange={(e) => updateDraft("shelves", e.target.value)} placeholder="favourites, rainy day" /></Field>
              </form>

              <div className="sticky bottom-2 z-10 mt-5 flex items-center justify-between gap-3 rounded-full border border-line bg-paper/95 py-1.5 pl-4 pr-1.5 shadow-sm backdrop-blur">
                <span className="text-xs text-ink-soft">{metaMutation.isSuccess && !detailsChanged ? "Saved ♡" : detailsChanged ? "Unsaved changes" : "All tidy"}</span>
                <Button onClick={() => metaMutation.mutate(draft)} disabled={!detailsChanged || metaMutation.isPending} className="h-9 rounded-full"><Save />{metaMutation.isPending ? "Saving" : "Save details"}</Button>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant={book.queue_pos ? "default" : "outline"} size="sm" className="rounded-full" disabled={queueMutation.isPending} onClick={() => queueMutation.mutate(!book.queue_pos)}><ListPlus />{book.queue_pos ? "In Up next" : "Add to Up next"}</Button>
                <Button variant="ghost" size="sm" className="rounded-full" onClick={() => setDraft({ ...draft, title: book.scraped_title ?? book.title, author: book.scraped_author ?? book.author, cover: book.scraped_cover_url ?? "" })}><RotateCcw />Restore scraped</Button>
                <Button variant="ghost" size="sm" onClick={() => setConfirm(confirm === "book" ? null : "book")} className="rounded-full text-destructive hover:text-destructive"><Trash2 />{confirm === "book" ? "Cancel" : "Delete book"}</Button>
                {confirm === "book" && <Button variant="destructive" size="sm" className="rounded-full" onClick={() => removeBookMutation.mutate()}>Confirm delete</Button>}
              </div>
            </section>

            <section className="py-7" aria-labelledby="exports-heading">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4"><div className="min-w-0"><p id="exports-heading" className="label text-tint">Export edition</p><p className="mt-1 text-sm text-ink-soft">Uses your saved title, author, and cover.</p></div><Download className="size-5 shrink-0 text-tint" /></div>
              <div className="mt-3 flex flex-wrap gap-2">{(["EPUB", "PDF", "Markdown", "Text"] as const).map((kind) => <Button key={kind} variant="outline" size="sm" disabled={busyExport !== null} onClick={() => void runExport(kind)}>{busyExport === kind && <Loader2 className="animate-spin" />}{kind}</Button>)}</div>
            </section>

            <section id="chapters" className="border-t border-line pt-7" aria-labelledby="chapters-heading">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3"><div className="min-w-0"><p className="label text-tint">Chapter ledger</p><h2 id="chapters-heading" className="mt-2 truncate font-display text-3xl font-semibold">{chapters.length} chapters</h2></div><span className="shrink-0 text-xs text-ink-soft">{filteredChapters.length} shown</span></div>

              <form onSubmit={(event) => { event.preventDefault(); const value = chapterUrl.trim(); if (value) addChapterMutation.mutate(value); }} className="mt-5 grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Input value={chapterUrl} onChange={(e) => setChapterUrl(e.target.value)} disabled={addChapterMutation.isPending} placeholder="Paste one chapter link…" className="min-w-0" />
                <Button disabled={addChapterMutation.isPending} className="w-full sm:w-auto">{addChapterMutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}Add chapter</Button>
              </form>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-tint">Extractor</span>
                <div className="grid grid-cols-2 gap-1 rounded-md border border-line p-1">
                  {([["direct", "Normal"], ["dynamic", "Dynamic"]] as const).map(([value, label]) => (
                    <Button key={value} type="button" size="sm" variant={engine === value ? "secondary" : "ghost"} onClick={() => setEngine(value)} className="h-7 px-3">{label}</Button>
                  ))}
                </div>
                <span className="text-[11px] text-ink-soft">{engine === "direct" ? "Fast and free." : "For sites that block the normal one."}</span>
              </div>
              {addChapterMutation.isError && <p className="mt-2 text-xs text-destructive">{(addChapterMutation.error as Error).message || "That chapter couldn't be read."}</p>}

              <div className="mt-3 rounded-xl border border-dashed border-line bg-paper-deep/40 p-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <p className="min-w-0 text-sm text-ink-soft">Or add a chapter by pasting its text.</p>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setPasteOpen((open) => !open)} className="shrink-0">
                    <FileText aria-hidden="true" />{pasteOpen ? "Hide" : "Paste text"}
                  </Button>
                </div>
                {pasteOpen && (
                  <form
                    className="mt-3 grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (pasteText.trim()) typedMutation.mutate({ title: pasteTitle.trim(), text: pasteText });
                    }}
                  >
                    <Input value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} placeholder="Chapter title (optional)" className="min-w-0" />
                    <textarea
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      rows={7}
                      placeholder="Paste the chapter text here — blank lines become paragraphs."
                      className="min-w-0 rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-inkline"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button disabled={!pasteText.trim() || typedMutation.isPending} size="sm">
                        {typedMutation.isPending ? <Loader2 className="animate-spin" /> : <Plus />}Save chapter
                      </Button>
                      <label className="shrink-0">
                        <input
                          type="file"
                          accept=".txt,.md,.markdown"
                          className="sr-only"
                          onChange={async (event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (!file) return;
                            setPasteText(await file.text());
                            if (!pasteTitle.trim()) setPasteTitle(file.name.replace(/\.(txt|md|markdown)$/i, ""));
                          }}
                        />
                        <span className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-xs transition-colors hover:border-inkline">
                          <Upload aria-hidden="true" className="size-3.5" />Load a text file
                        </span>
                      </label>
                      <span className="text-[11px] text-ink-soft">{pasteText.trim() ? `${pasteText.trim().split(/\s+/).length} words` : "No text yet"}</span>
                    </div>
                    {typedMutation.isError && <p className="text-xs text-destructive">{(typedMutation.error as Error).message}</p>}
                  </form>
                )}
              </div>
              {book.next_url && <Button variant="outline" onClick={() => moreMutation.mutate()} disabled={moreMutation.isPending} className="mt-2 w-full">{moreMutation.isPending && <Loader2 className="animate-spin" />}{moreMutation.isPending ? "Following next chapters…" : "Fetch newer chapters"}</Button>}
              <FetchLog lines={liveLog} title="Fetch log" />
              {reextractMutation.isError && <p className="mt-2 text-xs text-destructive">{(reextractMutation.error as Error).message}</p>}


              <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <label className="relative min-w-0"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search chapters" className="min-w-0 pl-9" /></label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-line p-1">{(["all", "unread", "read"] as const).map((value) => <Button key={value} type="button" size="sm" variant={filter === value ? "secondary" : "ghost"} onClick={() => { setFilter(value); setPage(1); }} className="h-7 px-2 capitalize">{value}</Button>)}</div>
                  <Button type="button" size="sm" variant="outline" className="h-9" title="Renumber every chapter 1 to N in its current order" disabled={sortMutation.isPending} onClick={() => setConfirmMaintenance(confirmMaintenance === "renumber" ? null : "renumber")}>
                    {sortMutation.isPending ? <Loader2 className="animate-spin" /> : <ArrowDownUp />}Fix numbering
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-9" title='Rename every chapter to "Chapter N"' disabled={renameMutation.isPending} onClick={() => setConfirmMaintenance(confirmMaintenance === "rename" ? null : "rename")}>
                    {renameMutation.isPending ? <Loader2 className="animate-spin" /> : <FileText />}Rename by number
                  </Button>
                </div>
              </div>
              {sortMutation.isError && <p className="mt-2 text-xs text-destructive">{(sortMutation.error as Error).message}</p>}
              {renameMutation.isError && <p className="mt-2 text-xs text-destructive">{(renameMutation.error as Error).message}</p>}
              {confirmMaintenance && (
                <div className="mt-3 grid gap-3 rounded-md border border-line bg-paper-deep/60 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{confirmMaintenance === "renumber" ? "Fix chapter numbering?" : `Rename all ${chapters.length} chapters?`}</p>
                    <p className="mt-1 text-xs text-ink-soft">{confirmMaintenance === "renumber" ? "This restores the current order to 1 through the final chapter." : 'Titles will become “Chapter 1”, “Chapter 2”, and so on.'}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmMaintenance(null)}>Cancel</Button>
                    <Button type="button" size="sm" disabled={sortMutation.isPending || renameMutation.isPending} onClick={() => confirmMaintenance === "renumber" ? sortMutation.mutate() : renameMutation.mutate()}>
                      {(sortMutation.isPending || renameMutation.isPending) && <Loader2 className="animate-spin" />}Confirm
                    </Button>
                  </div>
                </div>
              )}

              <div className={`mt-4 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs ${selected.size > 0 ? "sticky top-2 z-20 border-inkline bg-paper shadow-md" : "border-line bg-paper-deep/40 text-ink-soft"}`}>
                <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={allPageSelected} onChange={togglePage} className="size-4 accent-current" />Select page</label>
                {selected.size > 0 && <>
                  <span className="font-semibold text-ink">{selected.size} selected</span>
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => setSelected(new Set(filteredChapters.map((c) => c.id)))}>Select all {filteredChapters.length}</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2" disabled={bulkReadMutation.isPending} onClick={() => bulkReadMutation.mutate(true)}><CheckCircle2 />Mark read</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2" disabled={bulkReadMutation.isPending} onClick={() => bulkReadMutation.mutate(false)}><Circle />Mark unread</Button>
                  <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => { setSelected(new Set()); setConfirmBulk(false); }}>Clear</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 hover:text-destructive" onClick={() => setConfirmBulk(true)}><Trash2 />Delete selected</Button>
                </>}
              </div>
              {bulkDeleteMutation.isError && <p className="mt-2 text-xs text-destructive">{(bulkDeleteMutation.error as Error).message}</p>}
              {bulkReadMutation.isError && <p className="mt-2 text-xs text-destructive">{(bulkReadMutation.error as Error).message}</p>}
              {confirmBulk && (
                <div className="mt-3 grid gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                  <div><p className="text-sm font-semibold">Delete {selected.size} selected chapters?</p><p className="mt-1 text-xs text-ink-soft">Their saved highlights will also be removed. This cannot be undone.</p></div>
                  <div className="flex gap-2"><Button type="button" size="sm" variant="ghost" onClick={() => setConfirmBulk(false)}>Cancel</Button><Button type="button" size="sm" variant="destructive" disabled={bulkDeleteMutation.isPending} onClick={() => bulkDeleteMutation.mutate([...selected])}>{bulkDeleteMutation.isPending && <Loader2 className="animate-spin" />}Delete chapters</Button></div>
                </div>
              )}
              {pager}

              <div className="mt-2 divide-y divide-line border-y border-line">
                {pageChapters.map((chapter) => (
                  <ChapterRow key={chapter.id + chapter.title} selected={selected.has(chapter.id)} onSelect={() => toggleSelect(chapter.id)} chapter={chapter} total={chapters.length} busy={moveMutation.isPending} confirm={confirm} onConfirm={setConfirm} onSaveTitle={(title) => chapterMutation.mutate({ id: chapter.id, title })} onToggle={() => chapterMutation.mutate({ id: chapter.id, read: !chapter.read })} onMove={(target) => moveMutation.mutate({ id: chapter.id, target })} onReextract={() => reextractMutation.mutate(chapter.id)} reextracting={reextractMutation.isPending && reextractMutation.variables === chapter.id} onRemove={() => { removeChapterMutation.mutate(chapter.id); setConfirm(null); }} />
                ))}
                {filteredChapters.length === 0 && <p className="py-10 text-center text-sm text-ink-soft">No chapters match this view.</p>}
              </div>
              {pager}
            </section>
          </section>
        </div>
      </div>
    </main>
  );
}

function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return <label className={`block min-w-0 ${className}`}><span className="mb-1.5 block text-xs font-bold text-ink-soft">{label}</span>{children}</label>;
}

function ChapterRow({ selected, onSelect, chapter, total, busy, confirm, onConfirm, onSaveTitle, onToggle, onMove, onRemove, onReextract, reextracting }: {
  selected: boolean;
  onSelect: () => void;
  chapter: { id: string; n: number; title: string; words: number; flagged: boolean; read: boolean };
  total: number;
  busy: boolean;
  confirm: string | null;
  onConfirm: (id: string | null) => void;
  onSaveTitle: (title: string) => void;
  onToggle: () => void;
  onMove: (target: number) => void;
  onRemove: () => void;
  onReextract: () => void;
  reextracting: boolean;
}) {
  const [position, setPosition] = useState(String(chapter.n));
  useEffect(() => setPosition(String(chapter.n)), [chapter.n]);
  return (
    <div role="button" tabIndex={0} aria-pressed={selected} onClick={(event) => { if ((event.target as HTMLElement).closest("button,input,label")) return; onSelect(); }} onKeyDown={(event) => { if ((event.key === "Enter" || event.key === " ") && event.target === event.currentTarget) { event.preventDefault(); onSelect(); } }} className={`grid min-w-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 py-3 transition-colors sm:gap-3 ${selected ? "bg-pencil-soft/45" : "hover:bg-paper-deep/60"}`}>
      <label className="flex shrink-0 cursor-pointer items-center gap-2"><input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${chapter.title}`} className="size-4 accent-current" /><span className="grid size-8 place-items-center rounded-full bg-paper-deep font-mono text-[10px] text-ink-soft">{chapter.n}</span></label>
      <div className="min-w-0">
        <input defaultValue={chapter.title} onBlur={(e) => { if (e.target.value !== chapter.title) onSaveTitle(e.target.value); }} className="block w-full min-w-0 truncate border-b border-transparent bg-transparent text-sm font-semibold outline-none focus:border-inkline" />
        <p className={`mt-1 truncate text-[11px] ${chapter.flagged ? "text-destructive" : "text-ink-soft"}`}>{chapter.flagged ? "Check extraction" : `${chapter.words.toLocaleString()} words`} · {chapter.read ? "Read" : "Unread"}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <div className="hidden items-center gap-1 sm:flex" title="Move to position"><GripVertical className="size-3.5 text-ink-soft" /><Input aria-label={`Position for ${chapter.title}`} type="number" min={1} max={total} value={position} onChange={(e) => setPosition(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onMove(Number(position)); } }} className="h-8 w-14 px-1 text-center text-xs" /><Button type="button" variant="ghost" size="icon" disabled={busy || Number(position) === chapter.n} onClick={() => onMove(Number(position))} className="size-8" title="Move chapter"><Check /></Button></div>
        <Button type="button" variant="ghost" size="icon" onClick={onReextract} disabled={reextracting} className={`size-8 ${chapter.flagged ? "text-destructive" : "text-ink-soft"}`} title="Re-read this chapter from its source">{reextracting ? <Loader2 className="animate-spin" /> : <RefreshCw />}</Button>
        <Button type="button" variant="ghost" size="icon" onClick={onToggle} className={`size-8 ${chapter.read ? "text-tint" : "text-ink-soft"}`} title={chapter.read ? "Mark unread" : "Mark read"}>{chapter.read ? <CheckCircle2 /> : <Circle />}</Button>
        {confirm === chapter.id ? <div className="flex items-center gap-1"><Button type="button" variant="destructive" size="sm" onClick={onRemove} className="h-8 px-2">Remove</Button><Button type="button" variant="ghost" size="sm" onClick={() => onConfirm(null)} className="h-8 px-2">Cancel</Button></div> : <Button type="button" variant="ghost" size="icon" onClick={() => onConfirm(chapter.id)} className="size-8 text-ink-soft hover:text-destructive" title="Remove chapter"><Trash2 /></Button>}
      </div>
      <div className="col-start-2 col-end-4 flex items-center gap-2 sm:hidden"><span className="text-[11px] text-ink-soft">Move to</span><Input aria-label={`Position for ${chapter.title}`} type="number" min={1} max={total} value={position} onChange={(e) => setPosition(e.target.value)} className="h-8 w-16 px-2 text-xs" /><Button type="button" variant="outline" size="sm" disabled={busy || Number(position) === chapter.n} onClick={() => onMove(Number(position))} className="h-8">Move</Button></div>
    </div>
  );
}