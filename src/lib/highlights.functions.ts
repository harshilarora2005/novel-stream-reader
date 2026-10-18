import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type BookHighlight = {
  id: string;
  chapter_id: string;
  chapter_n: number;
  text: string;
  color: string;
};

export type HighlightRow = {
  id: string;
  book_id: string;
  book_title: string;
  book_slug: string;
  chapter_id: string;
  chapter_n: number;
  chapter_title: string;
  text: string;
  note: string;
  color: string;
  created_at: string;
};

export const addHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        bookId: z.string().uuid(),
        chapterId: z.string().uuid(),
        chapterN: z.number().int(),
        chapterTitle: z.string().max(300),
        text: z.string().min(2).max(4000),
        color: z.string().max(20).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("highlights")
      .insert({
        user_id: context.userId,
        book_id: data.bookId,
        chapter_id: data.chapterId,
        chapter_n: data.chapterN,
        chapter_title: data.chapterTitle,
        text: data.text,
        color: data.color ?? "rose",
      })
      .select("id")
      .single();
    if (error || !row) throw new Error(error?.message ?? "Could not save that highlight.");
    return { id: row.id };
  });

export const listBookHighlights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ bookId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("highlights")
      .select("id,chapter_id,chapter_n,text,color")
      .eq("book_id", data.bookId);
    if (error) throw new Error(error.message);
    return (rows ?? []) as unknown as BookHighlight[];
  });

export const listHighlights = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("highlights")
      .select(
        "id,book_id,chapter_id,chapter_n,chapter_title,text,note,color,created_at,books(title,slug)",
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      const book = row["books"] as { title?: string; slug?: string } | null;
      return {
        id: row["id"] as string,
        book_id: row["book_id"] as string,
        book_title: book?.title ?? "",
        book_slug: book?.slug ?? "",
        chapter_id: row["chapter_id"] as string,
        chapter_n: row["chapter_n"] as number,
        chapter_title: row["chapter_title"] as string,
        text: row["text"] as string,
        note: row["note"] as string,
        color: row["color"] as string,
        created_at: row["created_at"] as string,
      };
    }) as HighlightRow[];
  });

export const updateHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), note: z.string().max(2000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("highlights")
      .update({ note: data.note })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteHighlight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("highlights").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setHighlightColor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ id: z.string().uuid(), color: z.string().max(20) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("highlights")
      .update({ color: data.color })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
