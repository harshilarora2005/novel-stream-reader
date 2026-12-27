import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { readingChapterDto } from "@/lib/api-schemas/books";

export const Route = createFileRoute("/api/public/books/$bookId/chapters/$n")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getChapter",
        input: z.object({ bookId: z.uuid(), n: z.coerce.number().int() }),
        output: z.object({ chapter: readingChapterDto }),
        handler: async ({ input, supabase }) => {
          const [{ data: chapter, error }, { data: previous, error: previousError }, { data: next, error: nextError }] =
            await Promise.all([
              supabase
                .from("chapters")
                .select("id, book_id, n, title, content, content_html, words")
                .eq("book_id", input.bookId)
                .eq("n", input.n)
                .maybeSingle(),
              supabase
                .from("chapters")
                .select("n")
                .eq("book_id", input.bookId)
                .lt("n", input.n)
                .order("n", { ascending: false })
                .limit(1)
                .maybeSingle(),
              supabase
                .from("chapters")
                .select("n")
                .eq("book_id", input.bookId)
                .gt("n", input.n)
                .order("n", { ascending: true })
                .limit(1)
                .maybeSingle(),
            ]);
          if (error) throw error;
          if (previousError) throw previousError;
          if (nextError) throw nextError;
          if (!chapter) throw apiError(404, "Chapter not found");
          return {
            chapter: {
              id: chapter.id,
              bookId: chapter.book_id,
              n: chapter.n,
              title: chapter.title,
              content: chapter.content,
              contentHtml: chapter.content_html,
              words: chapter.words,
              previousN: previous?.n ?? null,
              nextN: next?.n ?? null,
            },
          };
        },
      }),
    ),
  },
});