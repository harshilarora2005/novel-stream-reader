import { z } from "zod/v4";

export const bookDto = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  author: z.string(),
  coverUrl: z.string().nullable(),
  description: z.string(),
  series: z.string().nullable(),
  volume: z.string().nullable(),
  progress: z.number().int(),
  currentChapter: z.number().int(),
  scrollPos: z.number(),
  lastReadAt: z.string().nullable(),
  status: z.string(),
  shelves: z.array(z.string()),
  rating: z.number(),
  createdAt: z.string(),
});

export const chapterSummaryDto = z.object({
  id: z.uuid(),
  n: z.number().int(),
  title: z.string(),
  words: z.number().int(),
  read: z.boolean(),
  flagged: z.boolean(),
});

export const readingChapterDto = z.object({
  id: z.uuid(),
  bookId: z.uuid(),
  n: z.number().int(),
  title: z.string(),
  content: z.string(),
  contentHtml: z.string().nullable(),
  words: z.number().int(),
  previousN: z.number().int().nullable(),
  nextN: z.number().int().nullable(),
});