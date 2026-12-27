import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiDelete, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/account")({
  server: {
    handlers: apiHandlers(
      apiDelete({
        name: "deleteMyAccount",
        input: z.object({ confirm: z.literal("delete") }),
        output: z.object({ deleted: z.boolean() }),
        handler: async ({ input, userId }) => {
          if (input.confirm !== "delete") return { deleted: false };
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const userTables = [
            await supabaseAdmin.from("highlights").delete().eq("user_id", userId),
            await supabaseAdmin.from("reading_book_days").delete().eq("user_id", userId),
            await supabaseAdmin.from("chapters").delete().eq("user_id", userId),
            await supabaseAdmin.from("books").delete().eq("user_id", userId),
            await supabaseAdmin.from("notes").delete().eq("user_id", userId),
            await supabaseAdmin.from("reader_prefs").delete().eq("user_id", userId),
            await supabaseAdmin.from("reading_days").delete().eq("user_id", userId),
          ];
          const failed = userTables.find((result) => result.error);
          if (failed?.error) throw failed.error;
          const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
          if (error) throw error;
          return { deleted: true };
        },
      }),
    ),
  },
});