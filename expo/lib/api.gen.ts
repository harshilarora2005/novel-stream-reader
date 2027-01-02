// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

export interface DeleteMyAccountInput {
  confirm: "delete";
}
export interface DeleteMyAccountOutput {
  deleted: boolean;
}
export function deleteMyAccount(input: DeleteMyAccountInput): Promise<DeleteMyAccountOutput> {
  return api.delete<DeleteMyAccountOutput>(`/api/public/account` + "?input=" + encodeURIComponent(JSON.stringify(input)));
}

export interface GetAppLinksOutput {
  libraryUrl: string;
}
export function getAppLinks(): Promise<GetAppLinksOutput> {
  return api.get<GetAppLinksOutput>(`/api/public/app-links`);
}

export interface GetBookInput {
  bookId: string;
}
export interface GetBookOutput {
  book: {
    id: string;
    slug: string;
    title: string;
    author: string;
    coverUrl: string | null;
    description: string;
    series: string | null;
    volume: string | null;
    progress: number;
    currentChapter: number;
    scrollPos: number;
    lastReadAt: string | null;
    status: string;
    shelves: string[];
    rating: number;
    createdAt: string;
  };
}
export function getBook(input: GetBookInput): Promise<GetBookOutput> {
  const { bookId, ...rest } = input;
  return api.get<GetBookOutput>(`/api/public/books/${encodeURIComponent(String(bookId))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface GetChapterInput {
  bookId: string;
  n: number;
}
export interface GetChapterOutput {
  chapter: {
    id: string;
    bookId: string;
    n: number;
    title: string;
    content: string;
    contentHtml: string | null;
    words: number;
    previousN: number | null;
    nextN: number | null;
  };
}
export function getChapter(input: GetChapterInput): Promise<GetChapterOutput> {
  const { bookId, n, ...rest } = input;
  return api.get<GetChapterOutput>(`/api/public/books/${encodeURIComponent(String(bookId))}/chapters/${encodeURIComponent(String(n))}` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface ListBooksOutput {
  books: {
    id: string;
    slug: string;
    title: string;
    author: string;
    coverUrl: string | null;
    description: string;
    series: string | null;
    volume: string | null;
    progress: number;
    currentChapter: number;
    scrollPos: number;
    lastReadAt: string | null;
    status: string;
    shelves: string[];
    rating: number;
    createdAt: string;
  }[];
}
export function listBooks(): Promise<ListBooksOutput> {
  return api.get<ListBooksOutput>(`/api/public/books`);
}

export interface ListChaptersInput {
  bookId: string;
  after?: number | null;
  pageSize?: number;
}
export interface ListChaptersOutput {
  chapters: {
    id: string;
    n: number;
    title: string;
    words: number;
    read: boolean;
    flagged: boolean;
  }[];
  total: number;
  nextAfter: number | null;
}
export function listChapters(input: ListChaptersInput): Promise<ListChaptersOutput> {
  const { bookId, ...rest } = input;
  return api.get<ListChaptersOutput>(`/api/public/books/${encodeURIComponent(String(bookId))}/chapters` + "?input=" + encodeURIComponent(JSON.stringify(rest)));
}

export interface SaveReadingPositionInput {
  bookId: string;
  n: number;
  pos: number;
  t: number;
}
export interface SaveReadingPositionOutput {
  saved: boolean;
}
export function saveReadingPosition(input: SaveReadingPositionInput): Promise<SaveReadingPositionOutput> {
  return api.post<SaveReadingPositionOutput>(`/api/public/reading-position`, input);
}
