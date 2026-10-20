import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Check, Copy, Download, Loader2, Save, Search, Trash2 } from "lucide-react";
import {
  listHighlights,
  updateHighlight,
  deleteHighlight,
  type HighlightRow,
} from "@/lib/highlights.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TabBar } from "@/components/TabBar";

export const Route = createFileRoute("/highlights")({
  head: () => ({
    meta: [
      { title: "Highlights — Marginal" },
      {
        name: "description",
        content:
          "Every passage you've highlighted across all your books in one place, with notes, search and text export.",
      },
      { property: "og:title", content: "Highlights — Marginal" },
      {
        property: "og:description",
        content: "Every highlighted passage across your library, with notes and export.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: Highlights,
});

function exportText(rows: HighlightRow[]): string {
  const lines: string[] = ["Highlights — Marginal", ""];
  let book = "";
  for (const r of rows) {
    if (r.book_title !== book) {
      book = r.book_title;
      lines.push("", book, "—".repeat(Math.min(book.length || 3, 40)));
    }
    lines.push(
      `Chapter ${r.chapter_n}${r.chapter_title ? ` · ${r.chapter_title}` : ""}`,
      `“${r.text}”`,
    );
    if (r.note.trim()) lines.push(`Note: ${r.note.trim()}`);
    lines.push("");
  }
  return lines.join("\n");
}

function Highlights() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);

  const fetchHls = useServerFn(listHighlights);
  const saveHl = useServerFn(updateHighlight);
  const dropHl = useServerFn(deleteHighlight);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate({ to: "/", replace: true });
      else setReady(true);
    });
  }, [navigate]);

  const hlsQuery = useQuery({
    queryKey: ["highlights"],
    queryFn: () => fetchHls(),
    enabled: ready,
    staleTime: 60 * 1000,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["highlights"] });

  const saveNote = useMutation({
    mutationFn: (vars: { id: string; note: string }) => saveHl({ data: vars }),
    onSuccess: async () => {
      await refresh();
      setEditing(null);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => dropHl({ data: { id } }),
    onSuccess: refresh,
  });

  const rows: HighlightRow[] = hlsQuery.data ?? [];
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.text.toLowerCase().includes(q) ||
        r.note.toLowerCase().includes(q) ||
        r.book_title.toLowerCase().includes(q) ||
        r.chapter_title.toLowerCase().includes(q),
    );
  }, [rows, search]);

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(exportText(visible));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  }

  function download() {
    const blob = new Blob([exportText(visible)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "marginal-highlights.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!ready) return <div className="min-h-screen bg-paper" />;

  return (
    <main className="min-h-screen bg-paper pb-32 font-body text-ink md:pb-16">
      <section className="mx-auto max-w-[820px] px-5 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 sm:pt-12">
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/library"
            search={{ tab: "shelf" }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft transition-colors hover:border-inkline hover:text-ink"
          >
            <ArrowLeft className="size-3.5" /> Library
          </Link>
          <p className="label shrink-0 text-tint">Highlights</p>
        </div>

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-tint">Your reading margins</p>
            <h1 className="mt-2 max-w-[18ch] text-balance font-display text-4xl">Lines worth keeping.</h1>
          </div>
          <p className="font-mono text-xs text-ink-soft">{visible.length} {visible.length === 1 ? "mark" : "marks"}</p>
        </div>

        <div className="mt-7 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search highlights…"
              className="pl-9"
            />
          </div>
          <Button variant="outline" onClick={copyAll} disabled={visible.length === 0}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy all"}
          </Button>
          <Button variant="outline" onClick={download} disabled={visible.length === 0}>
            <Download />
            Download .txt
          </Button>
        </div>

        <div className="mt-5 space-y-3">
          {hlsQuery.isLoading && (
            <p className="font-mono text-[11px] text-ink-soft">Opening your highlights…</p>
          )}

          {!hlsQuery.isLoading && rows.length === 0 && (
            <div className="rounded-xl border border-dashed border-line px-5 py-10 text-center">
              <p className="font-display text-xl">Nothing underlined yet</p>
              <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-soft">
                Select any passage while reading and tap “Highlight” — it will gather here across
                every book.
              </p>
            </div>
          )}

          {!hlsQuery.isLoading && rows.length > 0 && visible.length === 0 && (
            <p className="font-mono text-[11px] text-ink-soft">
              No highlights match “{search.trim()}”.
            </p>
          )}

          {visible.map((r) => (
            <article
              key={r.id}
              className="min-w-0 overflow-hidden rounded-xl border border-line bg-paper-deep/20 transition-colors hover:border-inkline"
            >
              <div className="grid grid-cols-[4px_minmax(0,1fr)]">
                <span aria-hidden="true" style={{ background: `var(--hl-${["rose", "amber", "sage", "sky"].includes(r.color) ? r.color : "rose"})` }} />
                <div className="min-w-0 p-4">
                  <blockquote className="font-display text-[17px] leading-relaxed text-pretty">“{r.text}”</blockquote>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <Link
                  to="/read/$slug"
                  params={{ slug: r.book_slug }}
                  search={{ ch: r.chapter_n }}
                  className="min-w-0 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:text-ink"
                >
                  <span className="truncate">
                    {r.book_title} · ch {r.chapter_n}
                    {r.chapter_title ? ` · ${r.chapter_title}` : ""}
                  </span>
                </Link>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => {
                      setEditing(editing === r.id ? null : r.id);
                      setDraft(r.note);
                    }}
                    aria-label={r.note ? "Edit note" : "Add note"}
                    className="rounded-md px-2 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink"
                  >
                    {r.note ? "Edit note" : "Add note"}
                  </button>
                  <button
                    onClick={() => remove.mutate(r.id)}
                    aria-label="Delete highlight"
                    className="rounded-md p-1.5 text-ink-soft opacity-60 transition-colors hover:bg-destructive/10 hover:text-destructive hover:opacity-100"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
              {editing === r.id ? (
                <div className="mt-3">
                  <textarea
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={3}
                    placeholder="Why does this line matter?"
                    className="w-full resize-y rounded-lg border border-line bg-paper-deep/40 px-3 py-2 text-[15px] leading-relaxed outline-none focus:border-inkline"
                  />
                  <div className="mt-2 flex gap-2">
                    <Button
                      onClick={() => saveNote.mutate({ id: r.id, note: draft })}
                      disabled={saveNote.isPending}
                    >
                      {saveNote.isPending ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Save />
                      )}
                      Save note
                    </Button>
                    <Button variant="outline" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                r.note.trim() && (
                  <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-paper-deep/40 px-3 py-2 text-[15px] leading-relaxed text-ink-soft">
                    {r.note}
                  </p>
                )
              )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
      <TabBar tab="marks" />
    </main>
  );
}
