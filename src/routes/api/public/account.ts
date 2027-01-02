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
          const [{ supabaseAdmin }, { deleteMarginalAccountData }] = await Promise.all([
            import("@/integrations/supabase/client.server"),
            import("@/lib/account-deletion.server"),
          ]);
          await deleteMarginalAccountData(supabaseAdmin, userId);
          return { deleted: true };
        },
      }),
    ),
  },
});
