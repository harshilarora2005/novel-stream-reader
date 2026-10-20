import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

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

const wordSchema = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[\p{L}]+(?:['’\-][\p{L}]+)*$/u);

export const lookupDictionaryWord = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ word: wordSchema }).parse(input))
  .handler(async ({ data }) => {
    const word = data.word;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
        { signal: controller.signal, headers: { Accept: "application/json" } },
      );

      if (response.status === 404) return { word, status: "not-found" as const };
      if (!response.ok) return { word, status: "unavailable" as const };

      const parsed = dictionaryEntrySchema.safeParse(await response.json());
      if (!parsed.success) return { word, status: "unavailable" as const };

      const entry = parsed.data[0];
      const pronunciation =
        entry?.phonetic ?? entry?.phonetics?.find((item) => item.text)?.text ?? null;
      const definitions = (entry?.meanings ?? [])
        .flatMap((meaning) =>
          (meaning.definitions ?? []).slice(0, 2).map((definition) => ({
            partOfSpeech: meaning.partOfSpeech ?? null,
            definition: definition.definition?.trim() ?? "",
          })),
        )
        .filter((definition) => definition.definition.length > 0)
        .slice(0, 4);

      if (definitions.length === 0) return { word, status: "not-found" as const };
      return { word, status: "found" as const, pronunciation, definitions };
    } catch {
      return { word, status: "unavailable" as const };
    } finally {
      clearTimeout(timeout);
    }
  });