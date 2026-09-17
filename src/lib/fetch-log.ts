export type FetchLogLine = { ms: number; kind: "info" | "ok" | "warn"; msg: string };

/** Collects a short, user-readable trace of what the fetcher did. */
export function makeLog(limit = 400, onLine?: (line: FetchLogLine) => void) {
  const started = Date.now();
  const lines: FetchLogLine[] = [];
  return {
    lines,
    add(kind: FetchLogLine["kind"], msg: string) {
      const line = { ms: Date.now() - started, kind, msg };
      lines.push(line);
      if (lines.length > limit) lines.splice(1, 1);
      onLine?.(line);
    },
  };
}
