import { describe, expect, it } from "bun:test";

import {
  paragraphIndexForPosition,
  positionForParagraphLocation,
  blocksFromHtml,
  parseSavedReadingPosition,
  paragraphText,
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
    expect(positionForParagraphLocation(4, 0.5, 9)).toBe(0.5);
    expect(positionForParagraphIndex(4, 9)).toBe(4 / 9);
    expect(paragraphIndexForPosition(1, 0)).toBe(0);
  });

  it("keeps separated rich-text paragraphs as distinct reader positions", () => {
    expect(blocksFromHtml("<div><p>First line.</p><p>Second <em>marked</em> line.</p></div>")).toEqual([
      { id: "0", text: "First line." },
      { id: "1", text: "Second marked line." },
    ]);
  });

  it("uses formatted chapter HTML when the plain-text chapter is empty", () => {
    expect(paragraphText("", "<p>First.</p><p>Second.</p>").map((block) => block.text)).toEqual([
      "First.",
      "Second.",
    ]);
  });

  it("uses rich HTML when saved plain text contains literal angle-bracket markup", () => {
    expect(paragraphText("<p>First line.</p><p>Second line.</p>", null).map((block) => block.text)).toEqual([
      "First line.",
      "Second line.",
    ]);
  });

  it("keeps chapter illustrations between their surrounding paragraphs", () => {
    expect(blocksFromHtml('<p>Before.</p><figure><img src="https://reader.example/plate.png" alt="A small map"/></figure><p>After.</p>')).toEqual([
      { id: "0", text: "Before." },
      { id: "1", imageUri: "https://reader.example/plate.png", alt: "A small map" },
      { id: "2", text: "After." },
    ]);
  });
});