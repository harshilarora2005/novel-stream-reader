import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { makeLog } from "./fetch-log";


export type BookRow = {
  id: string;
  slug: string;
  title: string;
  author: string;
  cover_url: string | null;
  scraped_title: string | null;
  scraped_author: string | null;
  scraped_cover_url: string | null;
  series: string | null;
  volume: string | null;
  tags: string[];
  source_url: string;
  mode: string;
  next_url: string | null;
  updating: boolean;
  current_chapter: number;
  progress: number;
  scroll_pos: number;
  last_read_at: string | null;
  created_at: string;
  description: string;
  rating: number;
  status: string;
  shelves: string[];
  queue_pos: number | null;
  chapter_count?: number;
};

export type ChapterRow = {
  id: string;
  n: number;
  title: string;
  words: number;
  url: string | null;
  flagged: boolean;
  read: boolean;
};

const prefsSchema = z.object({
  theme: z.string().optional(),
  autoNight: z.boolean().optional(),
  font: z.string().optional(),
  size: z.number().optional(),
  leading: z.number().optional(),
  width: z.number().optional(),
});

export type PrefsData = z.infer<typeof prefsSchema>;

export type { FetchLogLine } from "./fetch-log";



export const listBooks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("books")
      .select("*")
      .order("last_read_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as BookRow[];
    if (rows.length === 0) return rows;
    const counts = new Map<string, number>();
    for (let from = 0; ; from += 1000) {
      const { data: chapters, error: chapterError } = await context.supabase
        .from("chapters")
        .select("book_id")
        .in("book_id", rows.map((book) => book.id))
        .range(from, from + 999);
      if (chapterError) throw new Error(chapterError.message);
      for (const chapter of chapters ?? []) counts.set(chapter.book_id, (counts.get(chapter.book_id) ?? 0) + 1);
      if (!chapters || chapters.length < 1000) break;
    }
    return rows.map((book) => ({ ...book, chapter_count: counts.get(book.id) ?? 0 }));
  });

export const getBook = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: book } = await context.supabase
      .from("books")
      .select("*")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!book) return null;
    const chapters: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: page, error } = await context.supabase
        .from("chapters")
        .select("id,n,title,words,url,flagged,read")
        .eq("book_id", book.id)
        .order("n")
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      chapters.push(...(page ?? []));
      if (!page || page.length < 1000) break;
    }
    return {
      book: book as unknown as BookRow,
      chapters: (chapters ?? []) as unknown as ChapterRow[],
    };
  });

export const getChapter = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { bookId: string; n: number }) =>
    z.object({ bookId: z.string(), n: z.number() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row } = await context.supabase
      .from("chapters")
      .select("id,n,title,content,content_html,words,flagged,url")
      .eq("book_id", data.bookId)
      .eq("n", data.n)
      .maybeSingle();
    return row ?? null;
  });

/** Find words inside a book's chapter text; returns short snippets around each hit. */
export const searchBookText = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { bookId: string; q: string }) =>
    z.object({ bookId: z.string(), q: z.string().min(2).max(200) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const q = data.q.trim();
    const safe = q.replace(/[%_\\,()]/g, (c) => `\\${c}`);
    const { data: rows } = await context.supabase
      .from("chapters")
      .select("id,n,title,content")
      .eq("book_id", data.bookId)
      .ilike("content", `%${safe}%`)
      .order("n")
      .limit(200);
    const lower = q.toLowerCase();
    const hits: { id: string; n: number; title: string; snippet: string; count: number }[] = [];
    for (const r of rows ?? []) {
      const text = (r.content ?? "").replace(/\s+/g, " ");
      const t = text.toLowerCase();
      let count = 0;
      let first = -1;
      for (let i = t.indexOf(lower); i >= 0; i = t.indexOf(lower, i + lower.length)) {
        if (first < 0) first = i;
        count++;
      }
      if (first < 0) continue;
      const start = Math.max(0, first - 60);
      const end = Math.min(text.length, first + q.length + 80);
      hits.push({
        id: r.id,
        n: r.n,
        title: r.title,
        count,
        snippet: (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : ""),
      });
    }
    return hits;
  });


/** Look at a link and report what would be imported, without saving anything. */
export const previewSourceUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { url: string; engine?: "direct" | "dynamic" }) =>
    z
      .object({ url: z.string().url(), engine: z.enum(["direct", "dynamic"]).optional() })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { previewSource } = await import("./import.server");
    return previewSource(data.url, data.engine ?? "direct");
  });

export const importUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { url: string; from?: number; to?: number }) =>
    z
      .object({
        url: z.string().url(),
        from: z.number().int().min(1).optional(),
        to: z.number().int().min(1).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { runImport } = await import("./import.server");
    const log = makeLog();
    const result = await runImport(context.supabase, context.userId, data, log.add);
    return { ...result, log: log.lines };
  });

/** Append one chapter from a single chapter link. */
export const addChapterUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; url: string }) =>
    z.object({ slug: z.string(), url: z.string().url() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { runAddChapter } = await import("./import.server");
    const log = makeLog();
    const result = await runAddChapter(context.supabase, context.userId, data, log.add);
    return { ...result, log: log.lines };
  });

/** Pull in chapters published since the import. */
export const fetchMoreChapters = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; limit?: number }) =>
    z.object({ slug: z.string(), limit: z.number().min(1).max(5000).optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { runFetchMore } = await import("./import.server");
    const log = makeLog();
    const result = await runFetchMore(context.supabase, context.userId, data, log.add);
    return { ...result, log: log.lines };
  });


/** Move a chapter directly to a target position. Renumbering happens in one database call. */
export const moveChapter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; target: number }) =>
    z.object({ id: z.string(), target: z.number().int().min(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: position, error } = await context.supabase.rpc("move_chapter", {
      p_id: data.id,
      p_target: data.target,
    });
    if (error) throw new Error(error.message);
    return { ok: true, moved: true, position: position ?? data.target };
  });

/** Repair chapter numbering: renumber every chapter 1..N in its current order. */
export const renumberChapters = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: book } = await context.supabase
      .from("books")
      .select("id")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!book) throw new Error("Book not found.");
    const { data: count, error } = await context.supabase.rpc("renumber_chapters", {
      p_book_id: book.id,
    });
    if (error) throw new Error(error.message);
    return { ok: true, chapters: count ?? 0 };
  });

export const updateBookMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; patch: Record<string, unknown> }) =>
    z
      .object({
        slug: z.string(),
        patch: z.object({
          title: z.string().optional(),
          author: z.string().optional(),
          cover_url: z.string().nullable().optional(),
          series: z.string().nullable().optional(),
          volume: z.string().nullable().optional(),
          tags: z.array(z.string()).optional(),
          current_chapter: z.number().optional(),
          progress: z.number().optional(),
          scroll_pos: z.number().optional(),
          last_read_at: z.string().nullable().optional(),
          description: z.string().max(5000).optional(),
          rating: z.number().min(0).max(5).multipleOf(0.5).optional(),
          status: z.enum(["reading", "finished", "dropped", "planned"]).optional(),
          shelves: z.array(z.string().max(60)).max(30).optional(),
          queue_pos: z.number().int().nullable().optional(),
        }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("books")
      .update({ ...data.patch, updated_at: new Date().toISOString() } as never)
      .eq("slug", data.slug);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteBook = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("books").delete().eq("slug", data.slug);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateChapterMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; title?: string; read?: boolean }) =>
    z.object({ id: z.string(), title: z.string().optional(), read: z.boolean().optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const patch: Record<string, unknown> = {};
    if (data.title !== undefined) patch['title'] = data.title;
    if (data.read !== undefined) patch['read'] = data.read;
    const { error } = await context.supabase
      .from("chapters")
      .update(patch as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    if (data.read !== undefined) {
      const { data: chapter } = await context.supabase
        .from("chapters")
        .select("book_id")
        .eq("id", data.id)
        .maybeSingle();
      if (chapter) {
        const [{ count: total }, { count: read }] = await Promise.all([
          context.supabase.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", chapter.book_id),
          context.supabase.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", chapter.book_id).eq("read", true),
        ]);
        const progress = total ? Math.round(((read ?? 0) / total) * 100) : 0;
        const { error: progressError } = await context.supabase
          .from("books")
          .update({ progress, updated_at: new Date().toISOString() })
          .eq("id", chapter.book_id);
        if (progressError) throw new Error(progressError.message);
      }
    }
    return { ok: true };
  });

/** Chapter numbers close up after a delete, so move the saved reading spot with them. */
async function deletedNumbers(sb: any, ids: string[]) {
  const ns: number[] = [];
  let bookId: string | null = null;
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await sb.from("chapters").select("n,book_id").in("id", ids.slice(i, i + 200));
    for (const r of data ?? []) { ns.push(r.n); bookId = r.book_id; }
  }
  return { ns, bookId };
}

async function closeUpAfterDelete(sb: any, bookId: string, deletedNs: number[]) {
  const { data: book } = await sb.from("books").select("current_chapter,scroll_pos").eq("id", bookId).maybeSingle();
  await sb.rpc("renumber_chapters", { p_book_id: bookId });
  const [{ count: total }, { count: read }] = await Promise.all([
    sb.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", bookId),
    sb.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", bookId).eq("read", true),
  ]);
  const progress = total ? Math.round(((read ?? 0) / total) * 100) : 0;
  const patch: { progress: number; updated_at: string; current_chapter?: number; last_read_at?: string; scroll_pos?: number } = { progress, updated_at: new Date().toISOString() };
  if (book) {
    const cur = book.current_chapter as number;
    const removedSelf = deletedNs.includes(cur);
    const before = deletedNs.filter((n) => n < cur).length;
    let next = Math.max(1, cur - before);
    if (total) next = Math.min(next, total);
    if (next !== cur || removedSelf) {
      patch.current_chapter = next;
      patch.last_read_at = new Date().toISOString();
      if (removedSelf) patch.scroll_pos = 0;
    }
  }
  const { error } = await sb.from("books").update(patch as never).eq("id", bookId);
  if (error) throw new Error(error.message);
}

export const deleteChapter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { ns, bookId } = await deletedNumbers(context.supabase, [data.id]);
    await context.supabase.from("highlights").delete().eq("chapter_id", data.id);
    const { error } = await context.supabase.from("chapters").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    if (bookId) await closeUpAfterDelete(context.supabase, bookId, ns);
    return { ok: true };
  });

export const getBookForExport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: book } = await context.supabase
      .from("books")
      .select("id,title,author,cover_url,slug")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!book) throw new Error("Book not found.");
    const chapters: { n: number; title: string; content: string; content_html: string | null }[] = [];
    for (let from = 0; ; from += 200) {
      const { data: page, error } = await context.supabase
        .from("chapters")
        .select("n,title,content,content_html")
        .eq("book_id", book.id)
        .order("n")
        .range(from, from + 199);
      if (error) throw new Error(error.message);
      chapters.push(...(page ?? []));
      if (!page || page.length < 200) break;
    }
    return { book, chapters };
  });

export const getPrefs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase
      .from("reader_prefs")
      .select("data")
      .eq("user_id", context.userId)
      .maybeSingle();
    return (data?.data ?? null) as PrefsData | null;
  });

export const savePrefs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { data: PrefsData }) => z.object({ data: prefsSchema }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("reader_prefs")
      .upsert({
        user_id: context.userId,
        data: data.data as never,
        updated_at: new Date().toISOString(),
      });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Re-fetch a chapter's source page and replace its text with a fresh extraction. */
export const reextractChapter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { runReextract } = await import("./import.server");
    const log = makeLog();
    const result = await runReextract(context.supabase, data, log.add);
    return { ...result, log: log.lines };
  });


/** Rename every chapter to "Chapter N" using its current position. */
export const renameChaptersByNumber = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string }) => z.object({ slug: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: book } = await context.supabase.from("books").select("id").eq("slug", data.slug).maybeSingle();
    if (!book) throw new Error("Book not found.");
    const { data: count, error } = await context.supabase.rpc("rename_chapters_by_number", { p_book_id: book.id });
    if (error) throw new Error(error.message);
    return { ok: true, renamed: count ?? 0 };
  });

/** Delete many chapters at once, then close the gaps in numbering. */
export const deleteChapters = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; ids: string[] }) =>
    z.object({ slug: z.string(), ids: z.array(z.string()).min(1).max(10000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { ns } = await deletedNumbers(context.supabase, data.ids);
    for (let i = 0; i < data.ids.length; i += 200) {
      const chunk = data.ids.slice(i, i + 200);
      await context.supabase.from("highlights").delete().in("chapter_id", chunk);
      const { error } = await context.supabase.from("chapters").delete().in("id", chunk);
      if (error) throw new Error(error.message);
    }
    const { data: book } = await context.supabase.from("books").select("id").eq("slug", data.slug).maybeSingle();
    if (book) await closeUpAfterDelete(context.supabase, book.id, ns);
    return { ok: true, deleted: data.ids.length };
  });

/** Mark several chapters read or unread and keep the book's progress in sync. */
export const updateChaptersRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; ids: string[]; read: boolean }) =>
    z.object({ slug: z.string(), ids: z.array(z.string()).min(1).max(10000), read: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: book } = await context.supabase.from("books").select("id").eq("slug", data.slug).maybeSingle();
    if (!book) throw new Error("Book not found.");
    for (let i = 0; i < data.ids.length; i += 200) {
      const { error } = await context.supabase
        .from("chapters")
        .update({ read: data.read })
        .eq("book_id", book.id)
        .in("id", data.ids.slice(i, i + 200));
      if (error) throw new Error(error.message);
    }
    const [{ count: total }, { count: read }] = await Promise.all([
      context.supabase.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", book.id),
      context.supabase.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", book.id).eq("read", true),
    ]);
    const progress = total ? Math.round(((read ?? 0) / total) * 100) : 0;
    const { error: progressError } = await context.supabase
      .from("books")
      .update({ progress, updated_at: new Date().toISOString() })
      .eq("id", book.id);
    if (progressError) throw new Error(progressError.message);
    return { ok: true, updated: data.ids.length, progress };
  });

/** Rewrite a chapter's text with repaired paragraph breaks (drops kept formatting). */
export const fixChapterSpacing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; content: string }) =>
    z.object({ id: z.string().uuid(), content: z.string().max(2_000_000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("chapters")
      .update({ content: data.content, content_html: null })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Add active reading time (and words finished) to today's tally. */
export const logReading = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { day: string; seconds: number; words: number; bookId?: string | undefined }) =>
    z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), seconds: z.number().int().min(0).max(3600), words: z.number().int().min(0).max(200000), bookId: z.string().uuid().optional() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("log_reading", { p_day: data.day, p_seconds: data.seconds, p_words: data.words });
    if (error) throw new Error(error.message);
    if (data.bookId && data.seconds > 0) {
      await context.supabase.rpc("log_book_reading", { p_day: data.day, p_book: data.bookId, p_seconds: data.seconds });
    }
    return { ok: true };
  });

/** For each day, the cover of the book read the longest that day. */
export const getReadingCovers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("reading_book_days")
      .select("day,seconds,books(title,slug,cover_url)")
      .order("day", { ascending: false })
      .limit(1500);
    if (error) throw new Error(error.message);
    const best = new Map<string, { day: string; seconds: number; title: string; slug: string; cover_url: string | null }>();
    for (const r of (data ?? []) as unknown as { day: string; seconds: number; books: { title: string; slug: string; cover_url: string | null } | null }[]) {
      if (!r.books) continue;
      const cur = best.get(r.day);
      if (!cur || r.seconds > cur.seconds) best.set(r.day, { day: r.day, seconds: r.seconds, ...r.books });
    }
    return [...best.values()];
  });

export const getReadingDays = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("reading_days")
      .select("day,seconds,words")
      .order("day", { ascending: false })
      .limit(400);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
