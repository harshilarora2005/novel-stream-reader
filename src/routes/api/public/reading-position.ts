import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/reading-position")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "saveReadingPosition",
        input: z.object({
          bookId: z.uuid(),
          n: z.number().int().min(1),
          pos: z.number().min(0).max(1),
          t: z.number().int().min(0),
        }),
        output: z.object({ saved: z.boolean() }),
        handler: async ({ input, userId, supabase }) => {
          if (input.t > Date.now() + 60_000) throw apiError(400, "Position timestamp is in the future");
          const stamp = new Date(input.t).toISOString();
          const { data, error } = await supabase
            .from("books")
            .update({
              current_chapter: input.n,
              scroll_pos: input.pos,
              last_read_at: stamp,
              updated_at: stamp,
            })
            .eq("id", input.bookId)
            .eq("user_id", userId)
            .or(`last_read_at.is.null,last_read_at.lte.${stamp}`)
            .select("id")
            .maybeSingle();
          if (error) throw error;
          return { saved: Boolean(data) };
        },
      }),
    ),
  },
});