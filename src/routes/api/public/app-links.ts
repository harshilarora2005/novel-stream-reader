import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/app-links")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getAppLinks",
        output: z.object({ libraryUrl: z.url() }),
        handler: async ({ request }) => {
          const base = process.env["LOVABLE_SITE_URL"] || new URL(request.url).origin;
          return { libraryUrl: new URL("/library?tab=shelf", base).toString() };
        },
      }),
    ),
  },
});