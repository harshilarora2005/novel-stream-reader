export function readerCacheKeys(keys: readonly string[], userId: string, slugs: readonly string[]): string[] {
  const ownedPrefixes = [
    `marginal-library:${userId}`,
    `marginal-book:${userId}:`,
    `marginal-chapter:${userId}:`,
    `marginal-reader-font:${userId}`,
  ];
  const positions = new Set(slugs.map((slug) => `marginal-pos:${slug}`));
  return keys.filter((key) => ownedPrefixes.some((prefix) => key.startsWith(prefix)) || positions.has(key));
}