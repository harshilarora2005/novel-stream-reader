import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2, Pin, PinOff, Plus, Save, Search, Trash2 } from "lucide-react";
import { listNotes, createNote, updateNote, deleteNote, type NoteRow } from "@/lib/notes.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TabBar } from "@/components/TabBar";

export const Route = createFileRoute("/notes")({
  head: () => ({
    meta: [
      { title: "Notes — Marginal" },
      {
        name: "description",
        content:
          "A private scratchpad inside Marginal: keep ideas for future upgrades, links to sources and anything else worth remembering.",
      },
      { property: "og:title", content: "Notes — Marginal" },
      {
        property: "og:description",
        content: "A private scratchpad for ideas, links and plans, saved with your library.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  ssr: false,
  component: Notes,
});

/** Turn bare links in a note into clickable ones without touching the rest of the text. */
function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noreferrer noopener"
            className="break-all text-pencil underline decoration-dotted"
          >
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function Notes() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");

  const fetchNotes = useServerFn(listNotes);
  const addNote = useServerFn(createNote);
  const saveNote = useServerFn(updateNote);
  const dropNote = useServerFn(deleteNote);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate({ to: "/", replace: true });
      else setReady(true);
    });
  }, [navigate]);

  const notesQuery = useQuery({
    queryKey: ["notes"],
    queryFn: () => fetchNotes(),
    enabled: ready,
    staleTime: 60 * 1000,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["notes"] });

  const create = useMutation({
    mutationFn: () => addNote({ data: { title: "Untitled note", body: "" } }),
    onSuccess: async (res) => {
      await refresh();
      setEditing(res.id);
      setDraftTitle("Untitled note");
      setDraftBody("");
    },
  });

  const save = useMutation({
    mutationFn: (vars: { id: string; title: string; body: string }) =>
      saveNote({ data: vars }),
    onSuccess: async () => {
      await refresh();
      setEditing(null);
    },
  });

  const pin = useMutation({
    mutationFn: (vars: { id: string; pinned: boolean }) => saveNote({ data: vars }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => dropNote({ data: { id } }),
    onSuccess: refresh,
  });

  const notes: NoteRow[] = notesQuery.data ?? [];
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q),
    );
  }, [notes, search]);

  function beginEdit(note: NoteRow) {
    setEditing(note.id);
    setDraftTitle(note.title);
    setDraftBody(note.body);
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
          <p className="label shrink-0 text-tint">Notes</p>
        </div>

        <h1 className="mt-6 max-w-[18ch] text-balance font-display text-4xl tracking-tight">
          A margin of your own.
        </h1>
        <p className="mt-3 max-w-[52ch] text-pretty text-[15px] text-ink-soft">
          Keep plans, future upgrades, links and stray thoughts here. Only you can see them, and
          they follow you to every device.
        </p>

        <div className="mt-7 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your notes…"
              className="pl-9"
            />
          </div>
          <Button
            onClick={() => create.mutate()}
            disabled={create.isPending}
            className="w-full sm:w-auto"
          >
            {create.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            New note
          </Button>
        </div>

        <div className="mt-7 space-y-3">
          {notesQuery.isLoading && (
            <p className="font-mono text-[11px] text-ink-soft">Opening your notes…</p>
          )}

          {!notesQuery.isLoading && notes.length === 0 && (
            <div className="rounded-xl border border-dashed border-line px-5 py-10 text-center">
              <p className="font-display text-xl">Nothing written down yet</p>
              <p className="mx-auto mt-2 max-w-[40ch] text-sm text-ink-soft">
                Start a note for upgrade ideas, sources worth revisiting or anything you want to
                remember.
              </p>
            </div>
          )}

          {!notesQuery.isLoading && notes.length > 0 && visible.length === 0 && (
            <p className="font-mono text-[11px] text-ink-soft">
              No notes match “{search.trim()}”.
            </p>
          )}

          {visible.map((note) =>
            editing === note.id ? (
              <article
                key={note.id}
                className="min-w-0 rounded-xl border border-inkline bg-paper-deep/40 p-4"
              >
                <Input
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Title"
                  className="font-display text-lg"
                />
                <textarea
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  rows={10}
                  placeholder="Write anything — plans, links, snippets…"
                  className="mt-3 w-full resize-y rounded-lg border border-line bg-paper px-3 py-2 text-[15px] leading-relaxed outline-none focus:border-inkline"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    onClick={() =>
                      save.mutate({ id: note.id, title: draftTitle.trim(), body: draftBody })
                    }
                    disabled={save.isPending}
                  >
                    {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
                    Save note
                  </Button>
                  <Button variant="outline" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </div>
              </article>
            ) : (
              <article
                key={note.id}
                className="min-w-0 overflow-hidden rounded-xl border border-line p-4 transition-colors hover:border-inkline"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <button
                    onClick={() => beginEdit(note)}
                    className="min-w-0 text-left"
                    aria-label={`Edit ${note.title || "note"}`}
                  >
                    <h2 className="truncate font-display text-xl">
                      {note.title || "Untitled note"}
                    </h2>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                      {new Date(note.updated_at).toLocaleDateString(undefined, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      {note.pinned ? " · pinned" : ""}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => pin.mutate({ id: note.id, pinned: !note.pinned })}
                      aria-label={note.pinned ? "Unpin note" : "Pin note"}
                      title={note.pinned ? "Unpin" : "Pin to top"}
                      className={`rounded-md p-1.5 transition-colors hover:bg-paper-deep ${
                        note.pinned ? "text-pencil" : "text-ink-soft opacity-60"
                      }`}
                    >
                      {note.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                    </button>
                    <button
                      onClick={() => remove.mutate(note.id)}
                      aria-label={`Delete ${note.title || "note"}`}
                      className="rounded-md p-1.5 text-ink-soft opacity-60 transition-colors hover:bg-destructive/10 hover:text-destructive hover:opacity-100"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
                {note.body.trim() && (
                  <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-ink-soft">
                    <Linkify text={note.body} />
                  </p>
                )}
              </article>
            ),
          )}
        </div>
      </section>
      <TabBar tab="notes" />
    </main>
  );
}
