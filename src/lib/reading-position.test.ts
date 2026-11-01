import { describe, it as test } from "node:test";
import assert from "node:assert/strict";
import { parseReadingPosition, resolveReadingPosition } from "./reading-position";

const book = { id: "book-a", current_chapter: 2, scroll_pos: 0.4, last_read_at: "2026-11-01T10:00:00Z" };
const chapters = [{ n: 1 }, { n: 2 }, { n: 3 }];
const local = { n: 3, pos: 0.65, t: Date.parse("2026-11-01T10:01:00Z") };
describe("mobile reading resume", () => {
  test("latest device chapter and position win over an older remote save", () => {
    assert.deepEqual(resolveReadingPosition(book, chapters, local), { n: 3, pos: 0.65 });
  });
  test("a newer remote position wins across devices", () => {
    assert.deepEqual(resolveReadingPosition({ ...book, last_read_at: "2026-11-01T10:02:00Z" }, chapters, local), { n: 2, pos: 0.4 });
  });
  test("an explicitly requested chapter is not replaced by the resume chapter", () => {
    assert.deepEqual(resolveReadingPosition(book, chapters, local, 1), { n: 1, pos: 0 });
  });
  test("deleted chapter and another book's local position cannot be resumed", () => {
    assert.equal(resolveReadingPosition(book, chapters, { ...local, n: 9 }).n, 1);
    assert.equal(parseReadingPosition(JSON.stringify({ ...local, bookId: "book-b" }), book.id), null);
  });
  test("corrupt or out-of-range saved positions are rejected", () => {
    assert.equal(parseReadingPosition('{"n":3,"pos":2,"t":1}', book.id), null);
    assert.equal(parseReadingPosition("invalid", book.id), null);
  });
});