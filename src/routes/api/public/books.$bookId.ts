import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";
import { bookDto } from "@/lib/api-schemas/books";

export const Route = createFileRoute("/api/public/books/$bookId")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getBook",
        input: z.object({ bookId: z.uuid() }),
        output: z.object({ book: bookDto }),
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase
            .from("books")
            .select(
              "id, slug, title, author, cover_url, description, series, volume, progress, current_chapter, scroll_pos, last_read_at, status, shelves, rating, created_at",
            )
            .eq("id", input.bookId)
            .maybeSingle();
          if (error) throw error;
          if (!data) throw apiError(404, "Book not found");
          return {
            book: {
              id: data.id,
              slug: data.slug,
              title: data.title,
              author: data.author,
              coverUrl: data.cover_url,
              description: data.description,
              series: data.series,
              volume: data.volume,
              progress: data.progress,
              currentChapter: data.current_chapter,
              scrollPos: data.scroll_pos,
              lastReadAt: data.last_read_at,
              status: data.status,
              shelves: data.shelves,
              rating: Number(data.rating),
              createdAt: data.created_at,
            },
          };
        },
      }),
    ),
  },
});