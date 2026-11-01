import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const positionSchema = z.object({
  bookId: z.string().uuid(),
  n: z.number().int().min(1),
  pos: z.number().min(0).max(1),
  t: z.number().int().min(0).max(8_640_000_000_000_000),
});

export const Route = createFileRoute("/api/reading-position")({
  server: { handlers: {
    POST: async ({ request }) => {
      const { clientFromRequest } = await import("@/lib/http-auth.server");
      let session: Awaited<ReturnType<typeof clientFromRequest>>;
      try { session = await clientFromRequest(request); }
      catch { return new Response("Unauthorized", { status: 401 }); }
      const parsed = positionSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success || parsed.data.t > Date.now() + 60_000) return new Response("Bad request", { status: 400 });
      const { bookId, n, pos, t } = parsed.data;
      const stamp = new Date(t).toISOString();
      const { error } = await session.supabase.from("books")
        .update({ current_chapter: n, scroll_pos: pos, last_read_at: stamp, updated_at: stamp })
        .eq("id", bookId).eq("user_id", session.userId)
        .or(`last_read_at.is.null,last_read_at.lte.${stamp}`);
      return new Response(error ? "Could not save position" : null, {
        status: error ? 500 : 204, headers: { "Cache-Control": "no-store" },
      });
    },
  } },
});