import { unzipSync, strFromU8 } from "fflate";
import { parseHTML } from "linkedom";

export type UploadedChapter = { title: string; paragraphs: string[]; html: string; words: number };
export type UploadedBook = {
  title: string;
  author: string;
  chapters: UploadedChapter[];
};

const KEEP = new Set([
  "P","BR","EM","I","STRONG","B","U","S","BLOCKQUOTE","HR","H2","H3","H4","UL","OL","LI","SUP","SUB","SMALL",
]);

function clean(text: string): string[] {
  return text
    .split(/\n{1,}/)
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter((l) => l.length > 0);
}

function countWords(paragraphs: string[]) {
  return paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
}

/** Keep simple formatting from an EPUB chapter, drop everything else. */
function tidyHtml(fragment: string): string {
  const { document } = parseHTML(`<div id="root">${fragment}</div>`);
  const root = document.getElementById("root");
  if (!root) return "";
  root.querySelectorAll("script,style,nav,svg,img,image,a[epub\\:type]").forEach((el) => el.remove());
  const walk = (el: Element) => {
    for (const child of [...el.children]) walk(child as Element);
    if (!KEEP.has(el.tagName.toUpperCase())) {
      el.replaceWith(...[...el.childNodes]);
      return;
    }
    for (const attr of [...el.attributes]) el.removeAttribute(attr.name);
  };
  for (const child of [...root.children]) walk(child as Element);
  return (root.innerHTML || "").replace(/<p>\s*<\/p>/g, "").trim();
}

export function paragraphsToChapter(title: string, text: string): UploadedChapter {
  const paragraphs = clean(text);
  return {
    title: title.trim() || "Chapter",
    paragraphs,
    html: paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n"),
    words: countWords(paragraphs),
  };
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Split a plain text book on "Chapter N" style headings, or into one chapter. */
export function parseTextBook(text: string, fallbackTitle: string): UploadedBook {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const headingAt: number[] = [];
  const heading = /^\s{0,4}(chapter|chap\.?|ch\.?|episode|part)\s+([0-9]+|[ivxlc]+)\b.{0,80}$/i;
  lines.forEach((line, i) => {
    if (heading.test(line.trim()) && line.trim().length < 90) headingAt.push(i);
  });

  const chapters: UploadedChapter[] = [];
  if (headingAt.length >= 2) {
    for (const [idx, start] of headingAt.entries()) {
      const end = headingAt[idx + 1] ?? lines.length;
      const title = lines[start]!.trim();
      const body = lines.slice(start + 1, end).join("\n");
      const chapter = paragraphsToChapter(title, body);
      if (chapter.words > 0) chapters.push(chapter);
    }
  }
  if (chapters.length === 0) chapters.push(paragraphsToChapter(fallbackTitle, normalized));
  return { title: fallbackTitle, author: "Unknown", chapters };
}

/** Read an EPUB: spine order from the OPF, one chapter per document. */
export function parseEpub(bytes: Uint8Array, fallbackTitle: string): UploadedBook {
  const files = unzipSync(bytes);
  const names = Object.keys(files);
  const read = (name: string) => strFromU8(files[name] ?? new Uint8Array());

  const container = names.find((n) => n.toLowerCase().endsWith("meta-inf/container.xml"));
  let opfPath = "";
  if (container) {
    const m = read(container).match(/full-path="([^"]+)"/i);
    if (m) opfPath = m[1]!;
  }
  if (!opfPath) opfPath = names.find((n) => n.toLowerCase().endsWith(".opf")) ?? "";
  if (!opfPath) throw new Error("That EPUB has no readable package file.");

  const opf = read(opfPath);
  const base = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
  const { document } = parseHTML(`<div id="opf">${opf}</div>`);

  const title =
    document.querySelector("dc\\:title, title")?.textContent?.trim() || fallbackTitle;
  const author =
    document.querySelector("dc\\:creator, creator")?.textContent?.trim() || "Unknown";

  const manifest = new Map<string, string>();
  for (const item of [...document.querySelectorAll("item")]) {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifest.set(id, href);
  }

  const order: string[] = [];
  for (const ref of [...document.querySelectorAll("itemref")]) {
    const href = manifest.get(ref.getAttribute("idref") ?? "");
    if (href) order.push(href);
  }
  const docs = (order.length ? order : names.filter((n) => /\.x?html?$/i.test(n)))
    .map((href) => resolveEntry(names, base, href))
    .filter((n): n is string => Boolean(n));

  const chapters: UploadedChapter[] = [];
  for (const name of docs) {
    const raw = read(name);
    const page = parseHTML(raw);
    const body = page.document.querySelector("body");
    if (!body) continue;
    const heading = body.querySelector("h1,h2,h3")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const html = tidyHtml(body.innerHTML || "");
    const paragraphs = clean(body.textContent ?? "");
    const words = countWords(paragraphs);
    if (words < 40) continue; // covers, title pages, colophon
    chapters.push({
      title: heading || `Chapter ${chapters.length + 1}`,
      paragraphs,
      html,
      words,
    });
  }

  if (chapters.length === 0) throw new Error("No readable chapters were found in that EPUB.");
  return { title, author, chapters };
}

function resolveEntry(names: string[], base: string, href: string): string | null {
  const clean = decodeURIComponent(href.split("#")[0]!);
  const direct = `${base}${clean}`;
  if (names.includes(direct)) return direct;
  const tail = clean.split("/").pop() ?? clean;
  return names.find((n) => n.endsWith(`/${tail}`) || n === tail) ?? null;
}

/** Read a PDF's text and split it into chapters the same way a text file is. */
export async function parsePdfBook(
  bytes: Uint8Array,
  fallbackTitle: string,
): Promise<UploadedBook> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  const joined = Array.isArray(text) ? text.join("\n\n") : text;
  if (!joined.trim()) throw new Error("That PDF has no selectable text (it may be scanned images).");
  return parseTextBook(joined, fallbackTitle);
}
