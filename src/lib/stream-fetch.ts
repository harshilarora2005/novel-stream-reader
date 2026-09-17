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
};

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
