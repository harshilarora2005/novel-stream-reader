import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  extractFromHtml,
  fetchPage,
  findChapterLinks,
  findNextLink,
  pageMeta,
  slugify,
  sleep,
} from "./extract.server";

type Sb = SupabaseClient<Database>;
export type Log = (kind: "info" | "ok" | "warn", msg: string) => void;

const DELAY_MS = 120;
const MIN_WORDS = 60;
/** Keep a chapter-chain request below common hosting execution limits. */
const CHAIN_PASS_SIZE = 20;
/** How many unreadable pages in a row before we accept the chain has ended. */
const MAX_MISSES = 4;

/** Small jitter avoids bursty traffic without making long books painfully slow. */
function pause() {
  return sleep(DELAY_MS + Math.floor(Math.random() * 100));
}

/**
 * When a "next chapter" page won't load, most hosts number their chapter URLs,
 * so try the next number rather than abandoning the whole run.
 */
function guessNext(url: string): string | null {
  const m = url.match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return null;
  return `${m[1]}${Number(m[2]) + 1}${m[3]}`;
}


export function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** A contents page has many chapter links and little prose of its own. */
function detect(html: string, url: string) {
  const links = findChapterLinks(html, url);
  const self = extractFromHtml(html, url);
  const density = links.length ? self.words / links.length : Infinity;
  return { links, self, isIndex: links.length >= 5 && density < 250 };
}

/** Look at a link without saving anything, so a range can be chosen first. */
export async function previewSource(url: string) {
  const first = await fetchPage(url);
  const meta = pageMeta(first.html, first.finalUrl);
  const { links, isIndex, self } = detect(first.html, first.finalUrl);
  return {
    mode: isIndex ? ("index" as const) : ("chapter" as const),
    title: meta.title,
    author: meta.author,
    cover: meta.cover,
    words: self.words,
    total: links.length,
    links: links.slice(0, 3000),
  };
}

type Extracted = ReturnType<typeof extractFromHtml>;

function chapterRow(bookId: string, userId: string, n: number, c: Extracted) {
  return {
    book_id: bookId,
    user_id: userId,
    n,
    title: c.title || `Chapter ${n}`,
    content: c.paragraphs.join("\n\n"),
    content_html: c.html || null,
    words: c.words,
    url: c.url,
    flagged: c.flagged,
  };
}

export async function runImport(
  sb: Sb,
  userId: string,
  input: { url: string; from?: number | undefined; to?: number | undefined },
  log: Log,
) {
  log("info", `Opening ${host(input.url)}`);
  const first = await fetchPage(input.url);
  if (first.source === "dynamic") log("info", "Direct request was blocked · dynamic fetcher took over");
  const meta = pageMeta(first.html, first.finalUrl);
  const { links, isIndex, self: selfExtract } = detect(first.html, first.finalUrl);

  const mode: "index" | "chapter" = isIndex ? "index" : "chapter";
  let targets: { url: string; title?: string }[] = isIndex ? [...links] : [{ url: first.finalUrl }];

  if (isIndex && (input.from || input.to)) {
    const from = Math.max(1, input.from ?? 1);
    const to = Math.min(targets.length, input.to ?? targets.length);
    targets = targets.slice(from - 1, to);
    log("info", `Chapter range ${from}–${to} of ${links.length}`);
  }

  log(
    "ok",
    isIndex
      ? `Contents page detected — ${links.length} chapter links`
      : "Single chapter detected — following “next chapter” links",
  );
  log("info", `Title: ${meta.title || "unknown"} · Author: ${meta.author || "unknown"}`);

  const collected: Extracted[] = [];
  let nextUrl: string | null = null;

  if (mode === "index") {
    for (const [i, t] of targets.entries()) {
      try {
        const page = i === 0 && t.url === first.finalUrl ? first : await fetchPage(t.url);
        if (page.source === "dynamic") log("info", `Dynamic fetcher recovered ${t.title || `chapter ${i + 1}`}`);
        const ex = extractFromHtml(page.html, t.url);
        if (t.title && t.title.length > 2) ex.title = t.title;
        if (ex.words > MIN_WORDS) {
          collected.push(ex);
          log(
            ex.flagged ? "warn" : "ok",
            `${collected.length}. ${ex.title} — ${ex.words} words${ex.flagged ? " (looks short)" : ""}`,
          );
        } else {
          log("warn", `Skipped ${t.title || t.url} — too little text`);
        }
      } catch {
        log("warn", `Could not load ${t.url}`);
      }
      await pause();
    }
  } else {
    collected.push(selfExtract);
    log(
      selfExtract.flagged ? "warn" : "ok",
      `1. ${selfExtract.title} — ${selfExtract.words} words${selfExtract.flagged ? " (looks short)" : ""}`,
    );
    let cursor = findNextLink(first.html, first.finalUrl);
    const seen = new Set([first.finalUrl]);
    const cap = Math.min(input.to ?? 1000, CHAIN_PASS_SIZE);
    let misses = 0;
    while (cursor && !seen.has(cursor) && collected.length < cap) {
      const current: string = cursor;
      seen.add(current);
      await pause();
      try {
        const page = await fetchPage(current);
        if (page.source === "dynamic") log("info", `Dynamic fetcher recovered chapter ${collected.length + 1}`);
        const ex = extractFromHtml(page.html, current);
        if (ex.words > MIN_WORDS) {
          collected.push(ex);
          log(
            ex.flagged ? "warn" : "ok",
            `${collected.length}. ${ex.title} — ${ex.words} words${ex.flagged ? " (looks short)" : ""}`,
          );
        } else {
          log("warn", "Skipped a page with too little text");
        }
        misses = 0;
        cursor = findNextLink(page.html, page.finalUrl);
      } catch {
        misses += 1;
        const guess = guessNext(current);
        if (misses >= MAX_MISSES || !guess) {
          log("warn", "No more chapters could be loaded — stopping here");
          break;
        }
        log("warn", `Both fetchers missed a chapter — trying the next link (${misses}/${MAX_MISSES})`);
        cursor = guess;
      }
    }

    nextUrl = cursor;
  }

  if (collected.length === 0) throw new Error("Nothing readable was found on that page.");

  const bookTitle = (
    mode === "index" ? meta.title : meta.title.replace(/\s*[-–—|]\s*chapter.*$/i, "")
  ).trim();

  let slug = slugify(bookTitle);
  const { data: existing } = await sb.from("books").select("slug").like("slug", `${slug}%`);
  if ((existing ?? []).some((b: { slug: string }) => b.slug === slug)) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const { data: inserted, error: insErr } = await sb
    .from("books")
    .insert({
      user_id: userId,
      slug,
      title: bookTitle || "Untitled",
      author: meta.author,
      cover_url: meta.cover || null,
      scraped_title: bookTitle || "Untitled",
      scraped_author: meta.author,
      scraped_cover_url: meta.cover || null,
      source_url: first.finalUrl,
      mode,
      next_url: nextUrl,
      updating: mode === "chapter" && Boolean(nextUrl),
    })
    .select("id,slug")
    .single();
  if (insErr || !inserted) throw new Error(insErr?.message ?? "Could not save that book.");

  const rows = collected.map((c, i) => chapterRow(inserted.id, userId, i + 1, c));
  const { error: chErr } = await sb.from("chapters").insert(rows);
  if (chErr) throw new Error(chErr.message);

  const flagged = rows.filter((r) => r.flagged).length;
  log(
    "ok",
    `Saved ${rows.length} chapter${rows.length === 1 ? "" : "s"}${flagged ? ` · ${flagged} flagged for review` : ""}`,
  );
  if (nextUrl || mode === "index")
    log("info", "“Fetch newer chapters” will pick up anything published later");

  return { slug: inserted.slug, chapters: rows.length, mode, next: Boolean(nextUrl) };
}

export async function runAddChapter(
  sb: Sb,
  userId: string,
  input: { slug: string; url: string },
  log: Log,
) {
  const { data: book } = await sb.from("books").select("id").eq("slug", input.slug).maybeSingle();
  if (!book) throw new Error("Book not found.");

  const { data: existing } = await sb
    .from("chapters")
    .select("n,url")
    .eq("book_id", book.id)
    .order("n", { ascending: false });
  const rows = existing ?? [];
  if (rows.some((c: { url: string | null }) => c.url === input.url)) {
    throw new Error("That chapter is already in this book.");
  }

  log("info", `Opening ${host(input.url)}`);
  const page = await fetchPage(input.url);
  if (page.source === "dynamic") log("info", "Direct request was blocked · dynamic fetcher took over");
  const ex = extractFromHtml(page.html, page.finalUrl);
  if (ex.words < MIN_WORDS) throw new Error("Nothing readable was found on that page.");
  log(
    ex.flagged ? "warn" : "ok",
    `${ex.title} — ${ex.words} words${ex.flagged ? " (looks short)" : ""}`,
  );

  const n = (rows[0]?.n ?? 0) + 1;
  const { error } = await sb.from("chapters").insert(chapterRow(book.id, userId, n, ex));
  if (error) throw new Error(error.message);
  log("ok", `Saved as chapter ${n}`);

  const next = findNextLink(page.html, page.finalUrl);
  await sb
    .from("books")
    .update({ next_url: next, updating: Boolean(next) } as never)
    .eq("id", book.id);
  log("info", next ? "A following chapter link was found" : "No following chapter link found");

  return { added: 1, title: ex.title, next: Boolean(next) };
}

/**
 * Pull in chapters published after the import: follow the stored "next chapter"
 * link, and for books built from a contents page re-read that page for links
 * that aren't in the book yet.
 */
export async function runFetchMore(
  sb: Sb,
  userId: string,
  input: { slug: string; limit?: number | undefined },
  log: Log,
) {
  const { data: book } = await sb
    .from("books")
    .select("id,next_url,mode,source_url")
    .eq("slug", input.slug)
    .maybeSingle();
  if (!book) throw new Error("Book not found.");

  const { data: existing } = await sb
    .from("chapters")
    .select("n,url")
    .eq("book_id", book.id)
    .order("n", { ascending: false });
  const rows = existing ?? [];
  const seen = new Set(rows.map((c: { url: string | null }) => c.url).filter(Boolean) as string[]);
  let n = (rows[0]?.n ?? 0) + 1;
  let added = 0;
  const limit = input.limit ?? 1000;

  const save = async (ex: Extracted) => {
    const { error } = await sb.from("chapters").insert(chapterRow(book.id, userId, n, ex));
    if (error) throw new Error(error.message);
    log(
      ex.flagged ? "warn" : "ok",
      `${n}. ${ex.title} — ${ex.words} words${ex.flagged ? " (looks short)" : ""}`,
    );
    n += 1;
    added += 1;
  };

  let cursor: string | null = book.next_url;

  if (cursor) {
    log("info", `Following chapter links from ${host(cursor)} (up to ${limit})`);
    let misses = 0;
    while (cursor && !seen.has(cursor) && added < limit) {
      const current: string = cursor;
      seen.add(current);
      try {
        const page = await fetchPage(current);
        if (page.source === "dynamic") log("info", `Dynamic fetcher recovered chapter ${n}`);
        const ex = extractFromHtml(page.html, page.finalUrl);
        if (ex.words > MIN_WORDS) await save(ex);
        else log("warn", "Skipped a page with too little text");
        misses = 0;
        cursor = findNextLink(page.html, page.finalUrl);
      } catch {
        misses += 1;
        const guess: string | null = guessNext(current);
        if (misses >= MAX_MISSES || !guess) {
          log("warn", "No more chapters could be loaded — stopping here");
          break;
        }
        log("warn", `Both fetchers missed a chapter — trying the next link (${misses}/${MAX_MISSES})`);
        cursor = guess;
      }
      await pause();
    }

  }

  if (!cursor && book.mode === "index" && book.source_url) {
    log("info", `Re-reading the contents page at ${host(book.source_url)}`);
    try {
      const page = await fetchPage(book.source_url);
      const links = findChapterLinks(page.html, page.finalUrl);
      const missing = links.filter((l) => !seen.has(l.url));
      log(
        missing.length ? "ok" : "info",
        `${links.length} links listed · ${missing.length} not in this book yet`,
      );
      for (const link of missing.slice(0, limit - added)) {
        seen.add(link.url);
        try {
          const chapterPage = await fetchPage(link.url);
          if (chapterPage.source === "dynamic") log("info", `Dynamic fetcher recovered ${link.title || `chapter ${n}`}`);
          const ex = extractFromHtml(chapterPage.html, link.url);
          if (link.title && link.title.length > 2) ex.title = link.title;
          if (ex.words > MIN_WORDS) await save(ex);
          else log("warn", `Skipped ${link.title || link.url} — too little text`);
        } catch {
          log("warn", `Could not load ${link.url}`);
        }
        await pause();
      }
    } catch {
      log("warn", "The contents page could not be opened");
    }
  }

  await sb
    .from("books")
    .update({ next_url: cursor, updating: Boolean(cursor) } as never)
    .eq("id", book.id);

  log(
    added ? "ok" : "info",
    added
      ? `Added ${added} chapter${added === 1 ? "" : "s"}${cursor ? " · more still waiting" : " · caught up"}`
      : "Nothing new to add",
  );

  return { added, next: Boolean(cursor) };
}

/** Re-read a chapter's source page and replace its text with a fresh extraction. */
export async function runReextract(sb: Sb, input: { id: string }, log: Log) {
  const { data: chapter } = await sb
    .from("chapters")
    .select("id,url,title,words")
    .eq("id", input.id)
    .maybeSingle();
  if (!chapter) throw new Error("Chapter not found.");
  if (!chapter.url) throw new Error("This chapter has no source link to re-read.");

  log("info", `Re-reading ${host(chapter.url)}`);
  const page = await fetchPage(chapter.url);
  if (page.source === "dynamic") log("info", "Direct request was blocked · dynamic fetcher took over");
  const ex = extractFromHtml(page.html, page.finalUrl);
  if (ex.words < MIN_WORDS) throw new Error("Nothing readable was found on that page.");

  const { error } = await sb
    .from("chapters")
    .update({
      title: ex.title || chapter.title,
      content: ex.paragraphs.join("\n\n"),
      content_html: ex.html || null,
      words: ex.words,
      flagged: ex.flagged,
    } as never)
    .eq("id", chapter.id);
  if (error) throw new Error(error.message);

  log(
    ex.flagged ? "warn" : "ok",
    `${ex.title} — ${ex.words} words (was ${chapter.words})${ex.flagged ? " · still looks short" : ""}`,
  );
  return { words: ex.words, before: chapter.words, flagged: ex.flagged };
}
