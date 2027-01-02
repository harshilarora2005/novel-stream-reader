import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

const USER_TABLES = [
  "highlights",
  "reading_book_days",
  "chapters",
  "books",
  "notes",
  "reader_prefs",
  "reading_days",
] as const;

export async function deleteMarginalAccountData(
  admin: SupabaseClient<Database>,
  userId: string,
): Promise<void> {
  for (const table of USER_TABLES) {
    const { error } = await admin.from(table).delete().eq("user_id", userId);
    if (error) throw error;
  }

  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) throw error;
}
