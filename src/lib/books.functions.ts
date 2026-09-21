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
    return (data ?? []) as unknown as BookRow[];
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
    const { data: chapters } = await context.supabase
      .from("chapters")
      .select("id,n,title,words,url,flagged,read")
      .eq("book_id", book.id)
      .order("n");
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
    return { ok: true };
  });

export const deleteChapter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("chapters").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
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
    const { data: chapters } = await context.supabase
      .from("chapters")
      .select("n,title,content,content_html")
      .eq("book_id", book.id)
      .order("n");
    return { book, chapters: chapters ?? [] };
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

