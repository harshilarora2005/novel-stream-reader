import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { bookDto } from "@/lib/api-schemas/books";

export const Route = createFileRoute("/api/public/books")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listBooks",
        output: z.object({ books: z.array(bookDto) }),
        handler: async ({ supabase }) => {
          const { data, error } = await supabase
            .from("books")
            .select(
              "id, slug, title, author, cover_url, description, series, volume, progress, current_chapter, scroll_pos, last_read_at, status, shelves, rating, created_at",
            )
            .order("last_read_at", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false })
            .limit(150);
          if (error) throw error;
          return {
            books: data.map((book) => ({
              id: book.id,
              slug: book.slug,
              title: book.title,
              author: book.author,
              coverUrl: book.cover_url,
              description: book.description,
              series: book.series,
              volume: book.volume,
              progress: book.progress,
              currentChapter: book.current_chapter,
              scrollPos: book.scroll_pos,
              lastReadAt: book.last_read_at,
              status: book.status,
              shelves: book.shelves,
              rating: Number(book.rating),
              createdAt: book.created_at,
            })),
          };
        },
      }),
    ),
  },
});