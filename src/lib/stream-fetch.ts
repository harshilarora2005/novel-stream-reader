import { supabase } from "@/integrations/supabase/client";
import type { FetchLogLine } from "./fetch-log";

export type StreamBody = {
  action: "import" | "more" | "chapter" | "reextract";
  url?: string;
  slug?: string;
  id?: string;
  from?: number;
  to?: number;
  limit?: number;
  engine?: "direct" | "dynamic";
};

export type ImportResult = {
  slug: string;
  chapters: number;
  mode: string;
  next: boolean;
};

export type MoreResult = { added: number; next: boolean };

const PASS_SIZE = 20;
const MAX_CHAPTERS = Number.MAX_SAFE_INTEGER;

function coolDown() {
  return new Promise((resolve) => setTimeout(resolve, 350));
}

/** Calls the fetch endpoint and reports each log line as it arrives. */
export async function runStreamed<T>(
  body: StreamBody,
  onLine: (line: FetchLogLine) => void,
): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const res = await fetch("/api/fetch-stream", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    throw new Error(res.status === 401 ? "Please sign in again." : "That link couldn't be read.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | undefined;
  let failure: string | null = null;

  const handle = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    let payload: { t: string; line?: FetchLogLine; result?: T; message?: string };
    try {
      payload = JSON.parse(text);
    } catch {
      return;
    }
    if (payload.t === "log" && payload.line) onLine(payload.line);
    if (payload.t === "done") result = payload.result as T;
    if (payload.t === "error") failure = payload.message ?? "Something went wrong.";
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n");
      buffer = parts.pop() ?? "";
      for (const part of parts) handle(part);
    }
    if (done) break;
  }
  handle(buffer);

  if (failure) throw new Error(failure);
  if (result === undefined) throw new Error("The fetch stopped unexpectedly.");
  return result;
}

/** A pass can be cut off by the host; chapters are checkpointed, so just retry it. */
async function pass(
  body: StreamBody,
  report: (line: FetchLogLine) => void,
): Promise<MoreResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runStreamed<MoreResult>(body, report);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (attempt >= 3 || /sign in|not found/i.test(msg)) throw e;
      report({ ms: 0, kind: "warn", msg: `Pass was cut off · resuming from the last saved chapter (${attempt}/3)` });
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

/**
 * Long chapter chains run as separate, saved passes. A fresh request avoids
 * host/runtime cut-offs, while the pause between passes is gentler than
 * parallel fetching and keeps progress recoverable if a later pass fails.
 */
export async function runResumableImport(
  body: Extract<StreamBody, { action: "import" }> | StreamBody,
  onLine: (line: FetchLogLine) => void,
): Promise<ImportResult> {
  const started = Date.now();
  const report = (line: FetchLogLine) => onLine({ ...line, ms: Date.now() - started });
  const first = await runStreamed<ImportResult>(body, report);
  if (first.mode !== "chapter" || !first.next) return first;

  let chapters = first.chapters;
  let next: boolean = first.next;
  while (next && chapters < MAX_CHAPTERS) {
    report({ ms: 0, kind: "info", msg: `Saved checkpoint · starting a fresh pass from chapter ${chapters + 1}` });
    await coolDown();
    const p = await pass(
      { action: "more", slug: first.slug, limit: PASS_SIZE, ...(body.engine ? { engine: body.engine } : {}) },
      report,
    );
    chapters += p.added;
    next = p.next;
    if (p.added === 0) {
      report({ ms: 0, kind: "warn", msg: "Paused after a pass made no progress · Fetch newer chapters will resume here" });
      break;
    }
  }
  return { ...first, chapters, next };
}

export async function runResumableMore(
  slug: string,
  onLine: (line: FetchLogLine) => void,
  engine: "direct" | "dynamic" = "direct",
): Promise<MoreResult> {
  const started = Date.now();
  const report = (line: FetchLogLine) => onLine({ ...line, ms: Date.now() - started });
  let added = 0;
  let next: boolean = true;
  while (next && added < MAX_CHAPTERS) {
    const p = await pass({ action: "more", slug, limit: PASS_SIZE, engine }, report);
    added += p.added;
    next = p.next;
    if (!next || p.added === 0) break;
    report({ ms: 0, kind: "info", msg: `Saved checkpoint · starting a fresh pass (${added} added so far)` });
    await coolDown();
  }
  return { added, next };
}
