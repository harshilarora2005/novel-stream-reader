import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { chapterSummaryDto } from "@/lib/api-schemas/books";

export const Route = createFileRoute("/api/public/books/$bookId/chapters")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listChapters",
        input: z.object({
          bookId: z.uuid(),
          after: z.number().int().nullable().optional(),
          pageSize: z.number().int().min(20).max(100).default(60),
        }),
        output: z.object({
          chapters: z.array(chapterSummaryDto),
          total: z.number().int(),
          nextAfter: z.number().int().nullable(),
        }),
        handler: async ({ input, supabase }) => {
          let chaptersQuery = supabase
            .from("chapters")
            .select("id, n, title, words, read, flagged")
            .eq("book_id", input.bookId)
            .order("n", { ascending: true })
            .limit(input.pageSize);
          if (input.after !== undefined && input.after !== null) {
            chaptersQuery = chaptersQuery.gt("n", input.after);
          }
          const [{ data, error }, { count, error: countError }] = await Promise.all([
            chaptersQuery,
            supabase.from("chapters").select("id", { count: "exact", head: true }).eq("book_id", input.bookId),
          ]);
          if (error) throw error;
          if (countError) throw countError;
          const chapters = (data ?? []).map((chapter) => ({
            id: chapter.id,
            n: chapter.n,
            title: chapter.title,
            words: chapter.words,
            read: chapter.read,
            flagged: chapter.flagged,
          }));
          return {
            chapters,
            total: count ?? 0,
            nextAfter: chapters.length === input.pageSize ? (chapters.at(-1)?.n ?? null) : null,
          };
        },
      }),
    ),
  },
});