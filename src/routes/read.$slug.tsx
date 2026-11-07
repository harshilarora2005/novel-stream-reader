import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  List,
  Settings,
  Search,
  ChevronLeft,
  ChevronRight,
  Trash2,
  X,
  CheckCircle2,
  Circle,
  Copy,
  BookA,
  Loader2,
} from "lucide-react";
import {
  getBook,
  getChapter,
  deleteChapter,
  updateChapterMeta,
  searchBookText,
  fixChapterSpacing,
} from "@/lib/books.functions";
import {
  addHighlight,
  deleteHighlight,
  listBookHighlights,
  setHighlightColor,
} from "@/lib/highlights.functions";
import { lookupDictionaryWord } from "@/lib/dictionary.functions";
import { supabase } from "@/integrations/supabase/client";
import { parseReadingPosition, resolveReadingPosition, readingBlocks } from "@/lib/reading-position";
import { fontStack, useSettings } from "@/lib/settings";
import { ReaderSettings } from "@/components/ReaderSettings";
import { ReadingHud } from "@/components/ReadingHud";
import { AmbientSound } from "@/components/AmbientSound";
import { useReadingTimer } from "@/lib/use-reading-timer";
import { ChapterEditor } from "@/components/ChapterEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/read/$slug")({
  validateSearch: (search: Record<string, unknown>): { ch?: number | undefined } => ({
    ch: typeof search["ch"] === "number" ? (search["ch"] as number) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Reading — Marginal" },
      {
        name: "description",
        content:
          "A distraction-free reading view with parchment, sage, archive, night and obsidian themes, ambient sound, adjustable type, chapter list, in-book search, read aloud and saved place.",
      },
      { property: "og:title", content: "Reading — Marginal" },
      {
        property: "og:description",
        content: "Set like a paperback: adjustable type, four themes, saved place.",
      },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: Reader,
});

function Reader() {
  const { slug } = Route.useParams();
  const { ch } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const s = useSettings();
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [sel, setSel] = useState<{ x: number; y: number; text: string } | null>(null);
  const selectionRange = useRef<Range | null>(null);
  const selectionPinned = useRef(false);
  const [copiedSelection, setCopiedSelection] = useState(false);
  const [removing, setRemoving] = useState<{ id: string; x: number; y: number } | null>(null);
  const started = useRef(false);
  const [resume, setResume] = useState<{ n: number; pos: number } | null>(null);
  const accessToken = useRef<string | null>(null);
  const persistPosition = useRef<(() => void) | null>(null);

  const fetchBook = useServerFn(getBook);
  const fetchChapter = useServerFn(getChapter);
  const dropChapter = useServerFn(deleteChapter);
  const markChapter = useServerFn(updateChapterMeta);
  const saveHl = useServerFn(addHighlight);
  const dropHl = useServerFn(deleteHighlight);
  const fetchBookHls = useServerFn(listBookHighlights);
  const findText = useServerFn(searchBookText);
  const fixChapter = useServerFn(fixChapterSpacing);
  const recolorHl = useServerFn(setHighlightColor);
  const lookupWord = useServerFn(lookupDictionaryWord);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate({ to: "/", replace: true });
      else { accessToken.current = data.session.access_token; setReady(true); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      accessToken.current = session?.access_token ?? null;
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  const bookQuery = useQuery({
    queryKey: ["book", slug],
    queryFn: () => fetchBook({ data: { slug } }),
    enabled: ready,
    refetchOnMount: (query) => (query.state.data ? true : "always"),
  });

  const book = bookQuery.data?.book;
  const timer = useReadingTimer(book?.id);
  const chapters = useMemo(() => bookQuery.data?.chapters ?? [], [bookQuery.data]);

  // Resume where the reader left off (or the requested chapter), once.
  useEffect(() => {
    if (!book || started.current || chapters.length === 0) return;
    started.current = true;
    let local = null;
    try { local = parseReadingPosition(localStorage.getItem(`marginal-pos:${slug}`), book.id); } catch { /* storage unavailable */ }
    const place = resolveReadingPosition(book, chapters, local, ch);
    setResume(place);
    const i = chapters.findIndex((c) => c.n === place.n);
    setIndex(i >= 0 ? i : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, chapters]);

  const current = resume ? chapters[Math.min(index, chapters.length - 1)] : undefined;

  const chapterQuery = useQuery({
    queryKey: ["chapter", book?.id, current?.n],
    queryFn: () => {
      if (!book || !current) throw new Error("Chapter unavailable");
      return fetchChapter({ data: { bookId: book.id, n: current.n } });
    },
    enabled: Boolean(book && current),
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });

  // Warm the neighbouring chapters so turning the page is instant.
  useEffect(() => {
    if (!book || chapters.length === 0) return;
    const neighbours = [chapters[index + 1], chapters[index + 2], chapters[index - 1]];
    for (const c of neighbours) {
      if (!c) continue;
      void qc.prefetchQuery({
        queryKey: ["chapter", book.id, c.n],
        queryFn: () => fetchChapter({ data: { bookId: book.id, n: c.n } }),
        staleTime: 30 * 60 * 1000,
      });
    }
  }, [book, chapters, index, qc, fetchChapter]);

  const paragraphs = useMemo(
    () =>
      (chapterQuery.data?.content ?? "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean),
    [chapterQuery.data],
  );

  // Prefer the saved formatting (italics, images) when the extractor kept it.
  const richHtml = chapterQuery.data?.content_html?.trim() || null;

  // Highlights saved in this book, filtered to the open chapter.
  const hlQuery = useQuery({
    queryKey: ["book-highlights", book?.id],
    queryFn: () => {
      if (!book) throw new Error("Book unavailable");
      return fetchBookHls({ data: { bookId: book.id } });
    },
    enabled: Boolean(book),
    staleTime: 60 * 1000,
  });
  const chHls = useMemo(
    () => (hlQuery.data ?? []).filter((h) => h.chapter_n === current?.n),
    [hlQuery.data, current?.n],
  );

  // Wrap every occurrence of a saved highlight in the plain-text paragraphs.
  const renderPara = (p: string): React.ReactNode => {
    if (chHls.length === 0) return p;
    type Hit = { hl: string; t: string; c: string };
    let nodes: Array<string | Hit> = [p];
    for (const h of chHls) {
      nodes = nodes.flatMap((node) => {
        if (typeof node !== "string" || !node.includes(h.text)) return [node];
        const parts = node.split(h.text);
        const out: Array<string | Hit> = [];
        parts.forEach((part, i) => {
          out.push(part);
          if (i < parts.length - 1) out.push({ hl: h.id, t: h.text, c: h.color ?? "rose" });
        });
        return out;
      });
    }
    if (nodes.length === 1 && typeof nodes[0] === "string") return p;
    return nodes.map((node, i) =>
      typeof node === "string" ? (
        node
      ) : (
        <mark key={i} data-hl={node.hl} data-c={node.c}>
          {node.t}
        </mark>
      ),
    );
  };

  // Wrap highlights that live inside the rich (kept formatting) HTML too.
  const markedHtml = useMemo(() => {
    if (!richHtml || chHls.length === 0) return richHtml;
    let html = richHtml;
    for (const h of chHls) {
      if (html.includes(h.text)) {
        html = html
          .split(h.text)
          .join(`<mark data-hl="${h.id}" data-c="${h.color ?? "rose"}">${h.text}</mark>`);
      }
    }
    return html;
  }, [richHtml, chHls]);

  // Capture selection only after the user's gesture ends. Polling selectionchange
  // races native selection handles and makes touch selection feel truncated.
  useEffect(() => {
    const captureAfterGesture = () => {
      requestAnimationFrame(() => {
        const nativeSelection = window.getSelection();
        const text = nativeSelection?.toString().trim() ?? "";
        const root = document.querySelector("[data-reading-body]");
        if (!nativeSelection || nativeSelection.isCollapsed || text.length < 2 ||
          !nativeSelection.rangeCount || !root?.contains(nativeSelection.anchorNode) ||
          !root.contains(nativeSelection.focusNode)) {
          // A collapsed native range during tray interaction must not dismiss
          // the captured passage. The reader closes it explicitly.
          if (!selectionPinned.current) setSel(null);
          return;
        }
        if (selectionPinned.current && sel?.text === text) return;
        selectionRange.current = nativeSelection.getRangeAt(0).cloneRange();
        paintPinned(selectionRange.current);
        selectionPinned.current = true;
        setSel({ x: 0, y: 0, text });
      });
    };
    document.addEventListener("pointerup", captureAfterGesture);
    document.addEventListener("touchend", captureAfterGesture, { passive: true });
    document.addEventListener("keyup", captureAfterGesture);
    return () => {
      document.removeEventListener("pointerup", captureAfterGesture);
      document.removeEventListener("touchend", captureAfterGesture);
      document.removeEventListener("keyup", captureAfterGesture);
    };
  }, [sel?.text]);
  const [define, setDefine] = useState<{ word: string; text: string; loading: boolean } | null>(null);
  const [defineQuery, setDefineQuery] = useState("");

  // Paint the captured passage with the CSS Custom Highlight API so it stays
  // visible even when the browser drops the native selection.
  function paintPinned(range: Range | null) {
    const reg = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> } | undefined)?.highlights;
    const HL = (globalThis as unknown as { Highlight?: new (r: Range) => unknown }).Highlight;
    if (reg && HL) {
      if (range) reg.set("pinned-selection", new HL(range));
      else reg.delete("pinned-selection");
      return;
    }
    // Fallback: draw overlay boxes over the passage's line rectangles.
    document.querySelectorAll(".pin-rect").forEach((n) => n.remove());
    if (!range) return;
    for (const r of Array.from(range.getClientRects())) {
      if (r.width < 1) continue;
      const el = document.createElement("div");
      el.className = "pin-rect";
      el.style.left = `${r.left + window.scrollX}px`;
      el.style.top = `${r.top + window.scrollY}px`;
      el.style.width = `${r.width}px`;
      el.style.height = `${r.height}px`;
      document.body.appendChild(el);
    }
  }
  useEffect(() => () => paintPinned(null), []);
  // Re-anchor the fallback overlay when layout shifts.
  useEffect(() => {
    if (!sel) return;
    const repaint = () => selectionRange.current && paintPinned(selectionRange.current);
    window.addEventListener("resize", repaint);
    return () => window.removeEventListener("resize", repaint);
  }, [sel]);

  function clearSelection() {
    selectionPinned.current = false;
    selectionRange.current = null;
    paintPinned(null);
    setSel(null);
    setDefine(null);
    window.getSelection()?.removeAllRanges();
  }

  function preserveNativeSelection(event: ReactPointerEvent<HTMLElement>) {
    event.preventDefault();
    const range = selectionRange.current;
    if (!range) return;
    const nativeSelection = window.getSelection();
    nativeSelection?.removeAllRanges();
    nativeSelection?.addRange(range);
  }

  async function keep(color: string) {
    if (!sel || !book || !current) return;
    const { text } = sel;
    clearSelection();
    // Show it straight away; the save happens in the background.
    const key = ["book-highlights", book.id];
    const prev = qc.getQueryData(key);
    qc.setQueryData(key, (old: typeof hlQuery.data) => [
      ...(old ?? []),
      { id: `tmp-${Date.now()}`, chapter_id: current.id, chapter_n: current.n, text, color },
    ]);
    try {
      await saveHl({
        data: {
          bookId: book.id,
          chapterId: current.id,
          chapterN: current.n,
          chapterTitle: current.title,
          text,
          color,
        },
      });
    } catch {
      qc.setQueryData(key, prev);
    }
    void qc.invalidateQueries({ queryKey: key });
  }

  async function copySel() {
    if (!sel) return;
    try {
      await navigator.clipboard.writeText(sel.text);
      setCopiedSelection(true);
      window.setTimeout(() => setCopiedSelection(false), 1600);
    } catch {
      setCopiedSelection(false);
    }
  }

  async function defineWord(value = defineQuery) {
    const word = value.replace(/[‘’ʼ]/g, "'").trim().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").replace(/'s$/i, "").toLowerCase();
    if (!word) {
      setDefine({ word: "", text: "Enter a word to look up.", loading: false });
      return;
    }
    if (!/^[\p{L}]+(?:['’\-][\p{L}]+)*$/u.test(word)) {
      setDefine({ word, text: "Enter one word using letters, apostrophes, or hyphens.", loading: false });
      return;
    }
    setDefineQuery(word);
    setDefine({ word, text: "Looking it up…", loading: true });
    try {
      const result = await lookupWord({ data: { word } });
      if (result.status === "not-found") {
        setDefine({ word, text: `No definition found for “${word}”.`, loading: false });
        return;
      }
      if (result.status === "unavailable") {
        setDefine({ word, text: "The dictionary is unavailable right now. Check your connection and try again.", loading: false });
        return;
      }
      const lines = result.definitions.map(({ partOfSpeech, definition }) =>
        `${partOfSpeech ? `(${partOfSpeech}) ` : ""}${definition}`,
      );
      const text = `${result.pronunciation ? `${result.pronunciation}\n` : ""}${lines.join("\n\n")}`;
      setDefine({ word, text, loading: false });
    } catch {
      setDefine({ word, text: "Couldn't reach the dictionary. Check your connection and try again.", loading: false });
    }
  }

  function searchSel() {
    if (!sel) return;
    setQuery(sel.text.slice(0, 120));
    setSearchOpen(true);
  }

  function onMarkClick(e: MouseEvent) {
    if (!window.getSelection()?.isCollapsed) return;
    const mark = (e.target as HTMLElement).closest("mark[data-hl]");
    if (!mark) return;
    const id = mark.getAttribute("data-hl");
    if (id) setRemoving({ id, x: e.clientX, y: e.clientY });
  }

  async function recolor(id: string, color: string) {
    if (!book) return;
    const key = ["book-highlights", book.id];
    qc.setQueryData(key, (old: typeof hlQuery.data) =>
      (old ?? []).map((h) => (h.id === id ? { ...h, color } : h)),
    );
    setRemoving(null);
    try {
      await recolorHl({ data: { id, color } });
    } catch {
      void qc.invalidateQueries({ queryKey: key });
    }
  }

  // Repair broken line breaks: join a paragraph to the next when the
  // sentence clearly carries on, and turn *text* into italics.
  const [fixing, setFixing] = useState(false);
  const [editing, setEditing] = useState(false);
  async function saveEdit(paras: string[]) {
    if (!current || !book) return;
    setFixing(true);
    try {
      await fixChapter({ data: { id: current.id, content: paras.join("\n\n") } });
      await qc.invalidateQueries({ queryKey: ["chapter", book.id, current.n] });
      setEditing(false);
    } finally {
      setFixing(false);
    }
  }
  async function fixSpacing() {
    if (!current || !book) return;
    const text = paragraphs.length ? paragraphs : [];
    const out: string[] = [];
    for (const p of text) {
      const prev = out[out.length - 1];
      if (prev && !/[.!?…"”’)\]*~:]$/.test(prev) && /^[\p{Ll}\d,;'’(]/u.test(p)) {
        out[out.length - 1] = `${prev} ${p}`;
      } else out.push(p);
    }
    setFixing(true);
    try {
      await fixChapter({ data: { id: current.id, content: out.join("\n\n") } });
      await qc.invalidateQueries({ queryKey: ["chapter", book.id, current.n] });
    } finally {
      setFixing(false);
    }
  }



  // Track actual text blocks inside formatted chapters, not their wrapper.
  const blocks = () => {
    const body = document.querySelector("[data-reading-body]");
    return body ? readingBlocks(body) : [];
  };
  const readPos = () => {
    const els = blocks();
    if (!els.length) return 0;
    const line = window.innerHeight * 0.15;
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > line) {
        const within = r.height > 0 ? Math.min(1, Math.max(0, (line - r.top) / r.height)) : 0;
        return Math.min(0.9999, (i + within) / els.length);
      }
    }
    return 0.9999;
  };
  const localKey = `marginal-pos:${slug}`;
  const restoredChapter = useRef<string | null>(null);
  const posReady = useRef(false);
  const scrollFrac = useRef(0);

  // Seed the tracker before any sync can run, and cancel old reflow retries.
  useEffect(() => {
    if (!current || !resume || !chapterQuery.data || chapterQuery.isLoading ||
      restoredChapter.current === current.id) return;
    restoredChapter.current = current.id;
    posReady.current = false;
    const pos = current.n === resume.n ? resume.pos : 0;
    scrollFrac.current = pos;
    let tries = 0;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const apply = () => {
      if (cancelled) return;
      const els = blocks();
      if (pos > 0 && els.length) {
        const f = pos * els.length;
        const el = els[Math.min(els.length - 1, Math.floor(f))];
        if (el) {
          const r = el.getBoundingClientRect();
          window.scrollTo({ top: window.scrollY + r.top + r.height * (f % 1) - window.innerHeight * 0.15, behavior: "instant" });
        }
      } else if (pos === 0) window.scrollTo({ top: 0, behavior: "instant" });
      if (++tries < 8) retry = setTimeout(apply, 150);
      else posReady.current = true;
    };
    const frame = requestAnimationFrame(apply);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      clearTimeout(retry);
      // A query refresh must be allowed to restart interrupted restoration.
      if (!posReady.current) restoredChapter.current = null;
    };
  }, [current?.id, resume, chapterQuery.data, chapterQuery.isLoading]);

  useEffect(() => {
    if (!book || !current) return;
    const bookId = book.id;
    const n = current.n;
    let latest = { bookId, n, pos: scrollFrac.current, t: Date.now() };
    let lastSent = "";
    const capture = () => {
      // Preserve the seeded resume position while fonts and images settle.
      if (posReady.current) scrollFrac.current = readPos();
      latest = { bookId, n, pos: scrollFrac.current, t: Date.now() };
      try { localStorage.setItem(localKey, JSON.stringify(latest)); } catch { /* storage unavailable */ }
    };
    const send = () => {
      const token = accessToken.current;
      const signature = `${n}:${latest.pos}`;
      if (!token || signature === lastSent) return;
      lastSent = signature;
      void fetch("/api/reading-position", {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(latest),
      }).then((response) => {
        if (!response.ok) lastSent = "";
        else void qc.invalidateQueries({ queryKey: ["books"] });
      }).catch(() => { lastSent = ""; });
    };
    const push = () => { capture(); send(); };
    persistPosition.current = push;
    const onScroll = () => { if (posReady.current) capture(); };
    const onHide = () => { if (document.visibilityState === "hidden") push(); };
    const beat = setInterval(push, 15000);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", push);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearInterval(beat);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", push);
      document.removeEventListener("visibilitychange", onHide);
      // Do not read the next chapter's DOM from an old chapter's cleanup.
      if (posReady.current) send();
      persistPosition.current = null;
    };
  }, [book?.id, current?.id, localKey, qc]);

  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => {
      if (!current.read) timer.addWords(current.words);
      void markChapter({ data: { id: current.id, read: true } })
        .then(() => Promise.all([
          qc.invalidateQueries({ queryKey: ["book", slug] }),
          qc.invalidateQueries({ queryKey: ["books"] }),
        ])).catch(() => {});
      persistPosition.current?.();
    }, 1400);
    return () => clearTimeout(t);
  }, [current?.id, slug, markChapter, qc]);

  function go(next: number) {
    persistPosition.current?.();
    posReady.current = false;
    scrollFrac.current = 0;
    clearSelection();
    setRemoving(null);
    setIndex(next);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Full-text search across every chapter, debounced.
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);
  const textSearch = useQuery({
    queryKey: ["book-search", book?.id, debounced],
    queryFn: () => {
      if (!book) throw new Error("Book unavailable");
      return findText({ data: { bookId: book.id, q: debounced } });
    },
    enabled: Boolean(book && debounced.length >= 2),
    staleTime: 5 * 60 * 1000,
  });
  const matches = textSearch.data ?? [];
  const [jump, setJump] = useState<string | null>(null);

  // After opening a search result, scroll to and select the first match.
  useEffect(() => {
    if (!jump || chapterQuery.isLoading || !chapterQuery.data) return;
    const id = requestAnimationFrame(() => {
      const root = document.querySelector("[data-reading-body]");
      if (!root) return;
      const needle = jump.toLowerCase();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const i = (n.textContent ?? "").toLowerCase().indexOf(needle);
        if (i < 0) continue;
        const range = document.createRange();
        range.setStart(n, i);
        range.setEnd(n, i + jump.length);
        const r = range.getBoundingClientRect();
        window.scrollTo({ top: window.scrollY + r.top - window.innerHeight / 3, behavior: "smooth" });
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(range);
        break;
      }
      setJump(null);
    });
    return () => cancelAnimationFrame(id);
  }, [jump, chapterQuery.isLoading, chapterQuery.data]);

  const markSnippet = (snip: string) => {
    const q = debounced.toLowerCase();
    const i = snip.toLowerCase().indexOf(q);
    if (i < 0) return snip;
    return (
      <>
        {snip.slice(0, i)}
        <mark className="rounded-sm bg-pencil-soft px-0.5 text-inherit">{snip.slice(i, i + q.length)}</mark>
        {snip.slice(i + q.length)}
      </>
    );
  };



  if (!ready || bookQuery.isLoading || (!bookQuery.data && bookQuery.isFetching)) return <div className="min-h-screen bg-paper" />;

  if (!book) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper text-center text-ink">
        <div>
          <p className="font-display text-2xl">That book isn't on your shelf</p>
          <Link to="/library" search={{ tab: "shelf" }} className="mt-4 inline-block text-sm text-ink-soft underline">
            Back to library
          </Link>
        </div>
      </div>
    );
  }

  const progress = chapters.length ? ((index + 1) / chapters.length) * 100 : 0;

  return (
    <div className="min-h-screen overflow-x-clip bg-paper text-ink">
      <AmbientSound />
      <header
        className="sticky top-0 z-30 border-b border-line bg-paper/95 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto grid max-w-[1100px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 sm:px-6">
          <div className="flex items-center gap-1">
            <Link
              to="/book/$slug"
              params={{ slug: book.slug }}
              aria-label="Back to book"
              className="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-paper-deep hover:text-ink"
            >
              <ArrowLeft className="size-5" />
            </Link>
            <button
              onClick={() => setTocOpen(true)}
              aria-label="Chapters"
              className="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-paper-deep hover:text-ink"
            >
              <List className="size-5" />
            </button>
          </div>
          <p className="truncate text-center text-sm font-medium">{book.title}</p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search in book"
              className="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-paper-deep hover:text-ink"
            >
              <Search className="size-5" />
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              aria-label="Reader settings"
              className="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-paper-deep hover:text-ink"
            >
              <Settings className="size-5" />
            </button>
          </div>
        </div>
        {searchOpen && (
          <div className="mx-auto max-w-[720px] px-3 pb-3 sm:px-6">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find words anywhere in this book…"
                className="w-full rounded-full border border-line bg-paper-deep py-2.5 pl-9 pr-9 text-sm outline-none focus:border-inkline"
              />
              {query && (
                <button
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
            {debounced.length >= 2 && (
              <div className="mt-2 max-h-[55vh] overflow-y-auto rounded-xl border border-line bg-paper shadow-lg">
                <p className="border-b border-line px-4 py-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
                  {textSearch.isFetching
                    ? "Searching every page…"
                    : `${matches.length}${matches.length >= 200 ? "+" : ""} chapter${matches.length === 1 ? "" : "s"} · ${matches.reduce((a, m) => a + m.count, 0)} mentions`}
                </p>
                {!textSearch.isFetching && matches.length === 0 && (
                  <p className="px-4 py-6 text-center text-sm text-ink-soft">Not a whisper of “{debounced}”.</p>
                )}
                {matches.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      const i = chapters.findIndex((c) => c.id === m.id);
                      if (i >= 0) {
                        setJump(debounced);
                        if (i === index) chapterQuery.refetch();
                        else go(i);
                      }
                      setSearchOpen(false);
                    }}
                    className="block w-full border-b border-line/60 px-4 py-3 text-left last:border-0 hover:bg-paper-deep"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium">{m.title}</span>
                      <span className="shrink-0 font-mono text-[10px] text-ink-soft">
                        ch {m.n} · {m.count}×
                      </span>
                    </span>
                    <span className="mt-1 line-clamp-2 block font-display text-[13px] leading-snug text-ink-soft">
                      {markSnippet(m.snippet)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="h-0.5 w-full bg-ink/10">
          <div className="h-full bg-pencil transition-all" style={{ width: `${progress}%` }} />
        </div>
      </header>

      {current ? (
        <article
          className="mx-auto animate-fade px-5 pb-24 pt-12 sm:px-8"
        >
          <p className="text-center font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">
            Chapter {index + 1} of {chapters.length}
            {current.words > 0 && ` · ${Math.max(1, Math.round(current.words / 230))} min read`}
          </p>
          <h1 className="mx-auto mt-3 max-w-[24ch] text-balance text-center font-display text-3xl leading-tight tracking-tight sm:text-4xl">
            {current.title}
          </h1>
          <div className="mx-auto mt-6 flex items-center justify-center gap-3 text-pencil" aria-hidden>
            <span className="h-px w-10 bg-inkline" />
            <span className="text-sm">❦</span>
            <span className="h-px w-10 bg-inkline" />
          </div>

          <div
            data-reading-body
            onClick={onMarkClick}
            className="reading-body mx-auto mt-10"
            data-align={s.align}
            data-indent={s.indent ? "true" : "false"}
            style={{
              ["--para-gap" as string]: `${s.paraGap}em`,
              fontFamily: fontStack(s.font),
              fontSize: `${s.size}px`,
              lineHeight: s.leading,
              maxWidth: `${s.width}ch`,
            }}
          >
            {chapterQuery.isLoading ? (
              <div className="space-y-4 py-4" aria-label="Opening chapter">
                {[92, 100, 85, 97, 70].map((w, i) => (
                  <div key={i} className="h-3 animate-pulse rounded-full bg-ink/10" style={{ width: `${w}%` }} />
                ))}
              </div>
            ) : richHtml ? (
              <div
                className="chapter-html"
                dangerouslySetInnerHTML={{ __html: markedHtml ?? "" }}
              />
            ) : paragraphs.length === 0 ? (
              <p className="text-center font-mono text-[11px] text-destructive">
                This chapter came back empty — the source page may have blocked the reader.
              </p>
            ) : (
              paragraphs.map((p, i) => (
                <p key={i} className="text-pretty">
                  {renderPara(p)}
                </p>
              ))
            )}

            {!chapterQuery.isLoading && (
              <p data-reading-end className="mt-12 text-center font-display text-lg italic text-ink-soft">
                {index >= chapters.length - 1 ? "— the end, for now —" : "· · ·"}
              </p>
            )}
          </div>

          <nav className="mx-auto mt-14 grid max-w-[720px] grid-cols-[1fr_auto_1fr] items-center gap-3 border-t border-line pt-6">
            <button
              disabled={index === 0}
              onClick={() => go(index - 1)}
              className="flex items-center gap-1.5 justify-self-start rounded-lg border border-line px-3 py-2 text-sm text-ink-soft transition-colors hover:border-inkline hover:text-ink disabled:opacity-30"
            >
              <ChevronLeft className="size-4" /> Previous
            </button>
            <span className="font-mono text-[10px] text-ink-soft">
              {index + 1} / {chapters.length}
            </span>
            <button
              disabled={index >= chapters.length - 1}
              onClick={() => go(index + 1)}
              className="flex items-center gap-1.5 justify-self-end rounded-lg border border-line px-3 py-2 text-sm transition-colors hover:border-inkline disabled:opacity-30"
            >
              Next <ChevronRight className="size-4" />
            </button>
          </nav>
          <ReadingHud
            words={current.words}
            chapterKey={current.id}
            visible={s.hud && !chapterQuery.isLoading}
            continuous={s.flow === "continuous"}
            hasNext={index < chapters.length - 1}
            nextTitle={chapters[index + 1]?.title}
            onAdvance={() => go(index + 1)}
          />
        </article>
      ) : (
        <div className="mx-auto max-w-[420px] px-6 py-24 text-center">
          <p className="font-display text-2xl">No chapters left</p>
          <p className="mt-2 text-sm text-ink-soft">Every chapter in this book has been removed.</p>
          <button
            onClick={() => navigate({ to: "/book/$slug", params: { slug: book.slug } })}
            className="mt-5 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper"
          >
            Back to book
          </button>
        </div>
      )}

      {/* Chapter list */}
      <div
        onClick={() => setTocOpen(false)}
        className={`fixed inset-0 z-40 bg-ink/40 transition-opacity ${
          tocOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-full max-w-[340px] flex-col border-r border-line bg-paper transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          tocOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-line px-5 py-4">
          <h2 className="truncate font-display text-xl">Chapters</h2>
          <button
            onClick={() => setTocOpen(false)}
            aria-label="Close chapters"
            className="shrink-0 text-ink-soft hover:text-ink"
          >
            <X className="size-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {chapters.map((c, i) => (
            <div
              key={c.id}
              className={`group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 rounded-lg px-3 py-2.5 ${
                i === index ? "bg-pencil-soft/50" : "hover:bg-paper-deep"
              }`}
            >
              <button
                onClick={() => {
                  go(i);
                  setTocOpen(false);
                }}
                className="min-w-0 text-left"
              >
                <span className={`block truncate text-sm ${c.read ? "text-ink-soft" : ""}`}>
                  {c.title}
                </span>
                <span className="font-mono text-[10px] text-ink-soft">
                  {String(c.n).padStart(2, "0")} · {c.words.toLocaleString()} words
                  {c.read ? " · read" : ""}
                  {c.flagged ? " · check parse" : ""}
                </span>
              </button>
              <button
                onClick={async () => {
                  await markChapter({ data: { id: c.id, read: !c.read } });
                  await qc.invalidateQueries({ queryKey: ["book", slug] });
                }}
                aria-label={c.read ? `Mark ${c.title} unread` : `Mark ${c.title} read`}
                title={c.read ? "Mark unread" : "Mark read"}
                className={`shrink-0 rounded-md p-1.5 transition-colors hover:bg-paper-deep ${
                  c.read ? "text-pencil" : "text-ink-soft opacity-60 hover:opacity-100"
                }`}
              >
                {c.read ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}
              </button>
              <button
                onClick={async () => {
                  await dropChapter({ data: { id: c.id } });
                  await qc.invalidateQueries({ queryKey: ["book", slug] });
                }}
                aria-label={`Remove ${c.title}`}
                className="shrink-0 rounded-md p-1.5 text-ink-soft opacity-60 transition-colors hover:bg-destructive/10 hover:text-destructive hover:opacity-100"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      {/* A fixed reading tray keeps the passage visible while selection tools are used. */}
      {sel && (
        <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] mx-auto max-h-[55vh] max-w-[560px] overflow-y-auto rounded-2xl border border-line bg-paper/95 p-4 text-ink shadow-xl backdrop-blur-xl sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">Selected passage</p>
              <blockquote className="mt-1 line-clamp-3 border-l-2 border-pencil-soft pl-3 font-display text-sm leading-relaxed">“{sel.text}”</blockquote>
            </div>
            <button onPointerDown={preserveNativeSelection} onClick={clearSelection} aria-label="Close selection tools" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-paper-deep hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft">Mark</span>
            {(["rose", "amber", "sage", "sky"] as const).map((c) => (
              <button key={c} onPointerDown={preserveNativeSelection} onClick={() => keep(c)} aria-label={`Highlight ${c}`} className="size-7 rounded-full border border-line ring-offset-2 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" style={{ background: `var(--hl-${c})` }} />
            ))}
            <span className="mx-1 h-6 w-px bg-line" />
            <Button variant="outline" size="sm" onPointerDown={preserveNativeSelection} onClick={copySel}>
              {copiedSelection ? <CheckCircle2 /> : <Copy />}{copiedSelection ? "Copied" : "Copy"}
            </Button>
            <Button variant="outline" size="sm" onPointerDown={preserveNativeSelection} onClick={() => {
              const first = sel.text.split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, "") ?? "";
              setDefineQuery(first);
              setDefine({ word: first, text: "Enter a word to look up.", loading: false });
              if (first) void defineWord(first);
            }}>
              <BookA /> Define
            </Button>
            <Button variant="outline" size="sm" onPointerDown={preserveNativeSelection} onClick={searchSel}><Search /> Search</Button>
          </div>
          {define && (
            <div className="mt-3 border-t border-line pt-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Input aria-label="Dictionary word" value={defineQuery} onChange={(event) => setDefineQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void defineWord(); }} placeholder="Enter a word" />
                <Button onClick={() => void defineWord()} disabled={define.loading || !defineQuery.trim()}>{define.loading ? <Loader2 className="animate-spin" /> : <Search />} Look up</Button>
              </div>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-soft" aria-live="polite">{define.text}</p>
            </div>
          )}
        </div>
      )}

      {/* Tap a highlight to remove it */}
      {removing && (
        <div
          className="fixed z-50"
          style={{ left: removing.x, top: removing.y, transform: "translate(-50%, -130%)" }}
        >
          <div className="flex items-center gap-1 rounded-full border border-line bg-paper px-2 py-1 shadow-lg">
            {(["rose", "amber", "sage", "sky"] as const).map((c) => (
              <button
                key={c}
                onClick={() => recolor(removing.id, c)}
                aria-label={`Make ${c}`}
                className="size-5 rounded-full border border-line"
                style={{ background: `var(--hl-${c})` }}
              />
            ))}
            <button
              onClick={async () => {
                const id = removing.id;
                setRemoving(null);
                try {
                  await dropHl({ data: { id } });
                  if (book) await qc.invalidateQueries({ queryKey: ["book-highlights", book.id] });
                } catch {
                  // ignore
                }
              }}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink hover:bg-paper-deep"
            >
              <Trash2 className="size-3.5" /> Remove highlight
            </button>
            <button
              onClick={() => setRemoving(null)}
              aria-label="Close"
              className="rounded-md p-1 text-ink-soft hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      <ReaderSettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onEditChapter={current ? () => { setSettingsOpen(false); setEditing(true); } : undefined}
        onFixSpacing={current ? () => { setSettingsOpen(false); void fixSpacing(); } : undefined}
        fixing={fixing}
      />
      <ChapterEditor
        open={editing}
        title={current?.title ?? ""}
        paragraphs={paragraphs}
        saving={fixing}
        onClose={() => setEditing(false)}
        onSave={saveEdit}
      />
    </div>
  );
}
