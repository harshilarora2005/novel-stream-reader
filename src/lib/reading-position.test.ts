import { describe, expect, test } from "bun:test";
import { parseReadingPosition, resolveReadingPosition } from "./reading-position";

const book = { id: "book-a", current_chapter: 2, scroll_pos: 0.4, last_read_at: "2026-11-01T10:00:00Z" };
const chapters = [{ n: 1 }, { n: 2 }, { n: 3 }];
const local = { n: 3, pos: 0.65, t: Date.parse("2026-11-01T10:01:00Z") };
describe("mobile reading resume", () => {
  test("latest device chapter and position win over an older remote save", () => {
    expect(resolveReadingPosition(book, chapters, local)).toEqual({ n: 3, pos: 0.65 });
  });
  test("a newer remote position wins across devices", () => {
    expect(resolveReadingPosition({ ...book, last_read_at: "2026-11-01T10:02:00Z" }, chapters, local)).toEqual({ n: 2, pos: 0.4 });
  });
  test("an explicitly requested chapter is not replaced by the resume chapter", () => {
    expect(resolveReadingPosition(book, chapters, local, 1)).toEqual({ n: 1, pos: 0 });
  });
  test("deleted chapter and another book's local position cannot be resumed", () => {
    expect(resolveReadingPosition(book, chapters, { ...local, n: 9 })).n).toBe(1);
    expect(parseReadingPosition(JSON.stringify({ ...local, bookId: "book-b" }), book.id)).toBeNull();
  });
  test("corrupt or out-of-range saved positions are rejected", () => {
    expect(parseReadingPosition('{"n":3,"pos":2,"t":1}', book.id)).toBeNull();
    expect(parseReadingPosition("invalid", book.id)).toBeNull();
  });
});