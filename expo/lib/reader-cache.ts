import AsyncStorage from "@react-native-async-storage/async-storage";

import { readerCacheKeys } from "./reader-cache-keys";

export async function clearReaderCache(userId: string): Promise<void> {
  try {
    const [keys, rawLibrary] = await Promise.all([
      AsyncStorage.getAllKeys(),
      AsyncStorage.getItem(`marginal-library:${userId}`),
    ]);
    let slugs: string[] = [];
    if (rawLibrary) {
      try {
        const library = JSON.parse(rawLibrary) as { books?: { slug?: unknown }[] };
        slugs = (library.books ?? []).flatMap((book) => typeof book.slug === "string" ? [book.slug] : []);
      } catch {
        slugs = [];
      }
    }
    const owned = readerCacheKeys(keys, userId, slugs);
    if (owned.length) await AsyncStorage.multiRemove(owned);
  } catch {
    // A storage error must not prevent signing out or completing server-side account deletion.
  }
}