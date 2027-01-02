import { describe, expect, it } from "bun:test";

import { readerCacheKeys } from "./reader-cache-keys";

describe("reader cache cleanup", () => {
  it("clears the signed-out user's device copies without touching other accounts", () => {
    expect(readerCacheKeys(
      [
        "marginal-library:user-a",
        "marginal-book:user-a:book-1",
        "marginal-chapter:user-a:book-1:7",
        "marginal-reader-font:user-a",
        "marginal-pos:shared-slug",
        "marginal-library:user-b",
        "marginal-reader-font:user-b",
      ],
      "user-a",
      ["shared-slug"],
    )).toEqual([
      "marginal-library:user-a",
      "marginal-book:user-a:book-1",
      "marginal-chapter:user-a:book-1:7",
      "marginal-reader-font:user-a",
      "marginal-pos:shared-slug",
    ]);
  });
});