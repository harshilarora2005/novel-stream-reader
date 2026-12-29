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
  return Math.round(Math.min(1, Math.max(0, pos)) * (paragraphCount - 1));
}

export function positionForParagraphIndex(index: number, paragraphCount: number): number {
  if (paragraphCount <= 1) return 0;
  return Math.min(paragraphCount - 1, Math.max(0, index)) / (paragraphCount - 1);
}