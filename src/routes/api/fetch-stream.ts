import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  action: z.enum(["import", "more", "chapter", "reextract"]),
  url: z.string().url().optional(),
  slug: z.string().optional(),
  id: z.string().optional(),
  from: z.number().int().min(1).optional(),
  to: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).optional(),
  engine: z.enum(["direct", "dynamic"]).optional(),
});

/** Streams the fetch log line by line while the work happens. */
export const Route = createFileRoute("/api/fetch-stream")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { clientFromRequest } = await import("@/lib/http-auth.server");

        let session: Awaited<ReturnType<typeof clientFromRequest>>;
        try {
          session = await clientFromRequest(request);
        } catch {
          return new Response("Unauthorized", { status: 401 });
        }

        const parsed = bodySchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return new Response("Bad request", { status: 400 });
        const body = parsed.data;

        const runners = await import("@/lib/import.server");
        const encoder = new TextEncoder();
        const started = Date.now();

        const stream = new ReadableStream({
          async start(controller) {
            const send = (payload: unknown) =>
              controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
            const log = (kind: "info" | "ok" | "warn", msg: string) =>
              send({ t: "log", line: { ms: Date.now() - started, kind, msg } });

            try {
              let result: unknown;
              if (body.action === "import") {
                if (!body.url) throw new Error("A link is required.");
                result = await runners.runImport(
                  session.supabase,
                  session.userId,
                  { url: body.url, ...(body.from ? { from: body.from } : {}), ...(body.to ? { to: body.to } : {}), ...(body.engine ? { engine: body.engine } : {}) },
                  log,
                );
              } else if (body.action === "more") {
                if (!body.slug) throw new Error("A book is required.");
                result = await runners.runFetchMore(
                  session.supabase,
                  session.userId,
                  { slug: body.slug, ...(body.limit ? { limit: body.limit } : {}), ...(body.engine ? { engine: body.engine } : {}) },
                  log,
                );
              } else if (body.action === "chapter") {
                if (!body.slug || !body.url) throw new Error("A book and link are required.");
                result = await runners.runAddChapter(
                  session.supabase,
                  session.userId,
                  { slug: body.slug, url: body.url, ...(body.engine ? { engine: body.engine } : {}) },
                  log,
                );
              } else {
                if (!body.id) throw new Error("A chapter is required.");
                result = await runners.runReextract(session.supabase, { id: body.id, ...(body.engine ? { engine: body.engine } : {}) }, log);
              }
              send({ t: "done", result });
            } catch (error) {
              send({
                t: "error",
                message: error instanceof Error ? error.message : "Something went wrong.",
              });
            } finally {
              controller.close();
            }
          },
        });

        return new Response(stream, {
          headers: {
            "content-type": "application/x-ndjson; charset=utf-8",
            "cache-control": "no-store",
            "x-accel-buffering": "no",
          },
        });
      },
    },
  },
});
