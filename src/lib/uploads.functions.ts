import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Add a chapter by pasting or uploading its text — no link needed. */
export const addTypedChapter = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { slug: string; title?: string; text: string }) =>
    z
      .object({ slug: z.string(), title: z.string().max(200).optional(), text: z.string().min(1) })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { paragraphsToChapter } = await import("./upload.server");
    const { data: book } = await context.supabase
      .from("books")
      .select("id")
      .eq("slug", data.slug)
      .maybeSingle();
    if (!book) throw new Error("Book not found.");

    const { data: last } = await context.supabase
      .from("chapters")
      .select("n")
      .eq("book_id", book.id)
      .order("n", { ascending: false })
      .limit(1);
    const n = ((last ?? [])[0]?.n ?? 0) + 1;

    const chapter = paragraphsToChapter(data.title ?? `Chapter ${n}`, data.text);
    if (chapter.words === 0) throw new Error("That text is empty.");

    const { error } = await context.supabase.from("chapters").insert({
      book_id: book.id,
      user_id: context.userId,
      n,
      title: chapter.title,
      content: chapter.paragraphs.join("\n\n"),
      content_html: chapter.html,
      words: chapter.words,
      url: null,
      flagged: false,
    } as never);
    if (error) throw new Error(error.message);

    return { n, title: chapter.title, words: chapter.words };
  });

/** Create a whole book from an uploaded EPUB, PDF, text or markdown file. */
export const importBookFile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { name: string; base64: string }) =>
    z.object({ name: z.string().min(1), base64: z.string().min(1) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { parseEpub, parseTextBook, parsePdfBook } = await import("./upload.server");
    const { slugify } = await import("./extract.server");

    const binary = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
    const fallbackTitle =
      data.name.replace(/\.(epub|pdf|txt|md|markdown)$/i, "").replace(/[_-]+/g, " ").trim() ||
      "Untitled";
    const ext = (data.name.split(".").pop() ?? "").toLowerCase();

    let parsed;
    if (ext === "epub") parsed = parseEpub(binary, fallbackTitle);
    else if (ext === "pdf") parsed = await parsePdfBook(binary, fallbackTitle);
    else if (ext === "txt" || ext === "md" || ext === "markdown")
      parsed = parseTextBook(new TextDecoder().decode(binary), fallbackTitle);
    else throw new Error("Upload an EPUB, PDF, TXT or Markdown file.");

    let slug = slugify(parsed.title || fallbackTitle);
    const { data: existing } = await context.supabase
      .from("books")
      .select("slug")
      .like("slug", `${slug}%`);
    if ((existing ?? []).some((b: { slug: string }) => b.slug === slug)) {
      slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const { data: inserted, error: insErr } = await context.supabase
      .from("books")
      .insert({
        user_id: context.userId,
        slug,
        title: parsed.title || fallbackTitle,
        author: parsed.author,
        scraped_title: parsed.title || fallbackTitle,
        scraped_author: parsed.author,
        cover_url: parsed.cover ?? null,
        scraped_cover_url: parsed.cover ?? null,
        source_url: `upload://${data.name}`,
        mode: "upload",
        next_url: null,
        updating: false,
      } as never)
      .select("id,slug")
      .single();
    if (insErr || !inserted) throw new Error(insErr?.message ?? "Could not save that book.");

    const rows = parsed.chapters.map((c, i) => ({
      book_id: inserted.id,
      user_id: context.userId,
      n: i + 1,
      title: c.title || `Chapter ${i + 1}`,
      content: c.paragraphs.join("\n\n"),
      content_html: c.html || null,
      words: c.words,
      url: null,
      flagged: c.words < 250,
    }));
    const { error: chErr } = await context.supabase.from("chapters").insert(rows as never);
    if (chErr) throw new Error(chErr.message);

    return { slug: inserted.slug, title: parsed.title, chapters: rows.length };
  });
