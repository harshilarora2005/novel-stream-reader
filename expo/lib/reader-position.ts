export type SavedReadingPosition = {
  bookId: string;
  n: number;
  pos: number;
  t: number;
};

export type ReadingBookState = {
  id: string;
  currentChapter: number;
  scrollPos: number;
  lastReadAt: string | null;
};

export type ReaderBlock = { id?: string; text?: string; imageUri?: string; alt?: string };

function validPosition(value: unknown, bookId: string): value is SavedReadingPosition {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    row.bookId === bookId &&
    Number.isSafeInteger(row.n) &&
    Number(row.n) >= 1 &&
    typeof row.pos === "number" &&
    Number.isFinite(row.pos) &&
    row.pos >= 0 &&
    row.pos <= 1 &&
    Number.isSafeInteger(row.t) &&
    Number(row.t) >= 0
  );
}

export function parseSavedReadingPosition(raw: string | null, bookId: string): SavedReadingPosition | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validPosition(parsed, bookId) ? parsed : null;
  } catch {
    return null;
  }
}

export function resolveReadingPosition(
  book: ReadingBookState,
  local: SavedReadingPosition | null,
  requestedChapter?: number,
): SavedReadingPosition {
  if (Number.isSafeInteger(requestedChapter) && requestedChapter !== undefined && requestedChapter >= 1) {
    return { bookId: book.id, n: requestedChapter, pos: 0, t: 0 };
  }

  const remoteTime = book.lastReadAt ? Date.parse(book.lastReadAt) : 0;
  const remote: SavedReadingPosition = {
    bookId: book.id,
    n: Number.isSafeInteger(book.currentChapter) && book.currentChapter >= 1 ? book.currentChapter : 1,
    pos: Number.isFinite(book.scrollPos) ? Math.min(1, Math.max(0, book.scrollPos)) : 0,
    t: Number.isFinite(remoteTime) && remoteTime >= 0 ? remoteTime : 0,
  };

  return local && local.t > remote.t ? local : remote;
}

export function paragraphIndexForPosition(pos: number, paragraphCount: number): number {
  if (paragraphCount <= 1) return 0;
  return Math.min(paragraphCount - 1, Math.floor(Math.min(1, Math.max(0, pos)) * paragraphCount));
}

export function positionForParagraphIndex(index: number, paragraphCount: number): number {
  if (paragraphCount <= 1) return 0;
  return Math.min(paragraphCount - 1, Math.max(0, index)) / paragraphCount;
}

export function positionForParagraphLocation(index: number, within: number, paragraphCount: number): number {
  if (paragraphCount <= 1) return 0;
  const safeIndex = Math.min(paragraphCount - 1, Math.max(0, index));
  return (safeIndex + Math.min(1, Math.max(0, within))) / paragraphCount;
}

export function blocksFromHtml(html: string): ReaderBlock[] {
  const source = html.trim();
  if (!source) return [];

  const withoutNoise = source
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|iframe|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(?:br)\b[^>]*\/?\s*>/gi, "\n")
    .replace(/<\/(?:div|section|article|figure)\s*>/gi, "\n\n")
    .replace(/<(?:div|section|article|figure)\b[^>]*>/gi, "");
  const blockMarkup = /<(p|li|blockquote|h[1-6]|pre|figcaption|tr)\b[^>]*>([\s\S]*?)<\/\1\s*>|(<img\b[^>]*>)/gi;
  const matches = [...withoutNoise.matchAll(blockMarkup)];
  const blocks = matches.flatMap((match) => {
    const markup = match[2];
    if (markup !== undefined) {
      const output: ReaderBlock[] = [];
      const imageTag = /<img\b[^>]*>/gi;
      let cursor = 0;
      for (const image of markup.matchAll(imageTag)) {
        const index = image.index ?? cursor;
        output.push(...textBlocks(markup.slice(cursor, index)));
        const imageBlock = imageFromTag(image[0], output.length);
        if (imageBlock) output.push(imageBlock);
        cursor = index + image[0].length;
      }
      output.push(...textBlocks(markup.slice(cursor)));
      return output;
    }
    const imageBlock = imageFromTag(match[3] ?? "", 0);
    return imageBlock ? [imageBlock] : [];
  });

  if (blocks.length) {
    return blocks.map((block, index) => ({ ...block, id: String(index) }));
  }

  const plain = stripHtml(withoutNoise);
  const paragraphBlocks = plain.split(/\n\s*\n+/).map((line) => line.trim()).filter(Boolean);
  const lines = paragraphBlocks.length > 1 ? paragraphBlocks : plain.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const values = lines.length > 1 ? lines : splitLongText(lines[0] ?? plain);
  return values.map((text, index) => ({ id: String(index), text }));
}

function textBlocks(markup: string): ReaderBlock[] {
  const text = stripHtml(markup);
  return splitLongText(text).map((part) => ({ text: part }));
}

function imageFromTag(tag: string, index: number): ReaderBlock | null {
  const src = /\b(?:src|data-src)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.trim();
  if (!src || !(/^(?:https?:|data:image\/|file:\/\/)/i.test(src) || src.startsWith("//"))) return null;
  const uri = src.startsWith("//") ? `https:${src}` : decodeEntities(src);
  const alt = /\balt\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
  return { id: String(index), imageUri: uri, alt: alt ? decodeEntities(alt) : undefined };
}

function stripHtml(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, "").replace(/\r/g, "").trim());
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function splitLongText(value: string): string[] {
  const text = value.trim();
  if (!text) return [];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > 1100) {
    const candidate = rest.lastIndexOf(" ", 1100);
    const edge = candidate < 700 ? 1100 : candidate;
    chunks.push(rest.slice(0, edge).trim());
    rest = rest.slice(edge).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export function paragraphText(content: string, contentHtml: string | null): ReaderBlock[] {
  const html = contentHtml?.trim() || (/<[a-z][\s\S]*>/i.test(content) ? content : "");
  if (html) return blocksFromHtml(html);
  const plain = content.replace(/\r/g, "").trim();
  if (!plain) return [];
  const blocks = plain.split(/\n\s*\n+/).map((text) => text.trim()).filter(Boolean);
  const lines = blocks.length > 1 ? blocks : plain.split(/\n+/).map((text) => text.trim()).filter(Boolean);
  const values = lines.length > 1 ? lines : splitLongText(lines[0] ?? plain);
  return values.map((text, index) => ({ id: String(index), text }));
}