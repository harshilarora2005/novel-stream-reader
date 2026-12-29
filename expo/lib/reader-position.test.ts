import { describe, expect, it } from "bun:test";

import {
  paragraphIndexForPosition,
  parseSavedReadingPosition,
  positionForParagraphIndex,
  resolveReadingPosition,
} from "./reader-position";

const book = {
  id: "book-a",
  currentChapter: 8,
  scrollPos: 0.4,
  lastReadAt: "2026-12-26T10:00:00.000Z",
};

describe("mobile reading position", () => {
  it("keeps the newest device position when it is newer than the remote one", () => {
    const local = { bookId: "book-a", n: 9, pos: 0.7, t: Date.parse("2026-12-27T10:00:00.000Z") };
    expect(resolveReadingPosition(book, local)).toEqual(local);
  });

  it("keeps the newest remote chapter and position when the device copy is older", () => {
    const local = { bookId: "book-a", n: 7, pos: 0.2, t: Date.parse("2026-12-25T10:00:00.000Z") };
    expect(resolveReadingPosition(book, local)).toEqual({
      bookId: "book-a",
      n: 8,
      pos: 0.4,
      t: Date.parse(book.lastReadAt),
    });
  });

  it("rejects a saved position for another book and malformed storage", () => {
    expect(parseSavedReadingPosition('{"bookId":"book-b","n":2,"pos":0.3,"t":1}', "book-a")).toBeNull();
    expect(parseSavedReadingPosition("{broken", "book-a")).toBeNull();
  });

  it("opens a requested chapter at its beginning instead of restoring another chapter", () => {
    const local = { bookId: "book-a", n: 9, pos: 0.7, t: Date.now() };
    expect(resolveReadingPosition(book, local, 3)).toEqual({ bookId: "book-a", n: 3, pos: 0, t: 0 });
  });

  it("round-trips saved positions through the chapter's paragraph index", () => {
    expect(paragraphIndexForPosition(0.5, 9)).toBe(4);
    expect(positionForParagraphIndex(4, 9)).toBe(0.5);
    expect(paragraphIndexForPosition(1, 0)).toBe(0);
  });
});