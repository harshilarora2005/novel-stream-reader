import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const UA = "MarginalReader/1.0 (reading app dictionary)";

type Def = { partOfSpeech: string | null; definition: string };

const dictionaryEntrySchema = z.array(
  z.object({
    phonetic: z.string().optional(),
    phonetics: z.array(z.object({ text: z.string().optional() })).optional(),
    meanings: z
      .array(
        z.object({
          partOfSpeech: z.string().optional(),
          definitions: z.array(z.object({ definition: z.string().optional() })),
        }),
      )
      .optional(),
  }),
);

/** Strip quotes/punctuation around a selection and lowercase it. */
export function normalizeWord(raw: string) {
  return raw
    .normalize("NFC")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .trim()
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "")
    .replace(/'s$/i, "")
    .toLowerCase();
}

const wordSchema = z
  .string()
  .max(120)
  .transform(normalizeWord)
  .pipe(z.string().min(1).max(80).regex(/^[\p{L}]+(?:['\-][\p{L}]+)*$/u));

async function getJson(url: string, ms: number) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": UA },
    });
    if (res.status === 404) return { status: 404 as const };
    if (!res.ok) return { status: "error" as const };
    return { status: 200 as const, body: await res.json() };
  } catch {
    return { status: "error" as const };
  } finally {
    clearTimeout(t);
  }
}

const stripHtml = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

async function fromDictionaryApi(word: string) {
  const r = await getJson(
    `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
    5000,
  );
  if (r.status !== 200) return r.status === 404 ? "not-found" : "error";
  const parsed = dictionaryEntrySchema.safeParse(r.body);
  if (!parsed.success) return "error";
  const entry = parsed.data[0];
  const pronunciation =
    entry?.phonetic ?? entry?.phonetics?.find((p) => p.text)?.text ?? null;
  const definitions: Def[] = parsed.data
    .flatMap((e) => e.meanings ?? [])
    .flatMap((m) =>
      (m.definitions ?? []).slice(0, 2).map((d) => ({
        partOfSpeech: m.partOfSpeech ?? null,
        definition: d.definition?.trim() ?? "",
      })),
    )
    .filter((d) => d.definition)
    .slice(0, 4);
  return definitions.length ? { pronunciation, definitions } : "not-found";
}

async function fromWiktionary(word: string) {
  const r = await getJson(
    `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`,
    6000,
  );
  if (r.status !== 200) return r.status === 404 ? "not-found" : "error";
  const en = (r.body as { en?: { partOfSpeech?: string; definitions?: { definition?: string }[] }[] })?.en ?? [];
  const definitions: Def[] = en
    .flatMap((item) =>
      (item.definitions ?? [])
        .map((d) => stripHtml(d.definition ?? ""))
        .filter(Boolean)
        .slice(0, 2)
        .map((definition) => ({ partOfSpeech: item.partOfSpeech?.toLowerCase() ?? null, definition })),
    )
    .slice(0, 4);
  return definitions.length ? { pronunciation: null, definitions } : "not-found";
}

export const lookupDictionaryWord = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ word: wordSchema }).parse(input))
  .handler(async ({ data }) => {
    const word = data.word;
    const primary = await fromDictionaryApi(word);
    if (typeof primary === "object") return { word, status: "found" as const, ...primary };
    const fallback = await fromWiktionary(word);
    if (typeof fallback === "object") return { word, status: "found" as const, ...fallback };
    if (primary === "not-found" || fallback === "not-found")
      return { word, status: "not-found" as const };
    return { word, status: "unavailable" as const };
  });
