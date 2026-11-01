export type ReadingPosition = { n: number; pos: number; t: number; bookId?: string };

export function parseReadingPosition(raw: string | null, bookId: string): ReadingPosition | null {
  try {
    const p = JSON.parse(raw ?? "null");
    if (!p || !Number.isInteger(p.n) || p.n < 1 || !Number.isFinite(p.pos) ||
      p.pos < 0 || p.pos > 1 || !Number.isFinite(p.t) || p.t < 0 ||
      (p.bookId && p.bookId !== bookId)) return null;
    return p;
  } catch { return null; }
}

export function resolveReadingPosition(
  book: { id: string; current_chapter: number; scroll_pos: number; last_read_at: string | null },
  chapters: { n: number }[], local: ReadingPosition | null, requested?: number,
) {
  const newerLocal = local && (!book.last_read_at || local.t >= Date.parse(book.last_read_at));
  const wanted = requested ?? (newerLocal ? local.n : book.current_chapter);
  const n = chapters.some((c) => c.n === wanted) ? wanted : (chapters[0]?.n ?? 1);
  const pos = newerLocal && local.n === n ? local.pos : n === book.current_chapter ? book.scroll_pos : 0;
  return { n, pos: Number.isFinite(pos) ? Math.min(1, Math.max(0, pos)) : 0 };
}

export function readingBlocks(body: Element): HTMLElement[] {
  const rich = body.querySelector(".chapter-html");
  if (!rich) return Array.from(body.children).filter((el) => !el.hasAttribute("data-reading-end")) as HTMLElement[];
  const candidates = Array.from(rich.querySelectorAll<HTMLElement>("p,blockquote,h1,h2,h3,h4,h5,h6,li,pre,figure,img"));
  // Pick non-overlapping blocks, including image-only chapters.
  const leaves = candidates.filter((el) => !candidates.some((other) => other !== el && el.contains(other)));
  return leaves.length ? leaves : Array.from(rich.children) as HTMLElement[];
}