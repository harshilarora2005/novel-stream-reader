import assert from "node:assert/strict";
import { describe, it as test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { deleteMarginalAccountData } from "./account-deletion.server";

const expectedTables = [
  "highlights",
  "reading_book_days",
  "chapters",
  "books",
  "notes",
  "reader_prefs",
  "reading_days",
];

function makeAdmin(failingTable?: string) {
  const events: string[] = [];
  const admin = {
    from(table: string) {
      return {
        delete() {
          return {
            async eq(column: string, value: string) {
              events.push(`${table}:${column}:${value}`);
              return {
                error: table === failingTable ? new Error(`delete failed: ${table}`) : null,
              };
            },
          };
        },
      };
    },
    auth: {
      admin: {
        async deleteUser(userId: string) {
          events.push(`auth:${userId}`);
          return { error: null };
        },
      },
    },
  };
  return { admin: admin as unknown as SupabaseClient<Database>, events };
}

describe("account deletion", () => {
  test("clears only the requested user's Marginal records before deleting their login", async () => {
    const { admin, events } = makeAdmin();
    await deleteMarginalAccountData(admin, "user-123");

    assert.deepEqual(events, [
      ...expectedTables.map((table) => `${table}:user_id:user-123`),
      "auth:user-123",
    ]);
  });

  test("keeps the login when any account-data deletion fails", async () => {
    const { admin, events } = makeAdmin("books");

    await assert.rejects(
      () => deleteMarginalAccountData(admin, "user-123"),
      /delete failed: books/,
    );
    assert.deepEqual(events, [
      "highlights:user_id:user-123",
      "reading_book_days:user_id:user-123",
      "chapters:user_id:user-123",
      "books:user_id:user-123",
    ]);
  });
});
