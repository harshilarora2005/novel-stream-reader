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

  const tocTitles = readEpubToc(names, read, document, manifest, base);

  const chapters: UploadedChapter[] = [];
  for (const name of docs) {
    const raw = read(name);
    const page = parseHTML(raw);
    const body = page.document.querySelector("body");
    if (!body) continue;
    const heading = body.querySelector("h1,h2,h3")?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const html = tidyHtml(body.innerHTML || "");
    // Put breaks after block elements so paragraphs don't run together.
    body
      .querySelectorAll("p,div,h1,h2,h3,h4,h5,h6,li,blockquote,br,tr")
      .forEach((el) => el.after(page.document.createTextNode("\n")));
    const paragraphs = clean(body.textContent ?? "");
    const words = countWords(paragraphs);
    if (words < 40) continue; // covers, title pages, colophon
    const tocTitle = tocTitles.get(name);
    const useHeading = heading && heading.length < 150 && heading !== title;
    chapters.push({
      title: tocTitle || (useHeading ? heading : "") || `Chapter ${chapters.length + 1}`,
      paragraphs,
      html,
      words,
    });
  }

  if (chapters.length === 0) throw new Error("No readable chapters were found in that EPUB.");
  return { title, author, chapters };
}

/** Chapter names from the EPUB's own contents list (nav.xhtml or toc.ncx). */
function readEpubToc(
  names: string[],
  read: (n: string) => string,
  opfDoc: Document,
  manifest: Map<string, string>,
  base: string,
) {
  const map = new Map<string, string>();
  const navItem = [...opfDoc.querySelectorAll("item")].find((i) =>
    (i.getAttribute("properties") ?? "").split(/\s+/).includes("nav"),
  );
  const ncxHref = [...opfDoc.querySelectorAll("item")]
    .find((i) => i.getAttribute("media-type") === "application/x-dtbncx+xml")
    ?.getAttribute("href");
  const add = (fileBase: string, href: string | null | undefined, label: string | null | undefined) => {
    const text = label?.replace(/\s+/g, " ").trim();
    if (!href || !text) return;
    const entry = resolveEntry(names, fileBase, href);
    if (entry && !map.has(entry)) map.set(entry, text);
  };
  const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/") + 1) : "");
  try {
    const navPath = navItem ? resolveEntry(names, base, navItem.getAttribute("href") ?? "") : null;
    if (navPath) {
      const nav = parseHTML(read(navPath)).document;
      const toc = nav.querySelector('nav[epub\\:type="toc"]') ?? nav.querySelector("nav");
      toc?.querySelectorAll("a").forEach((a) => add(dirOf(navPath), a.getAttribute("href"), a.textContent));
    }
    const ncxPath = ncxHref ? resolveEntry(names, base, ncxHref) : null;
    if (ncxPath && map.size === 0) {
      const ncx = parseHTML(`<div>${read(ncxPath)}</div>`).document;
      ncx.querySelectorAll("navPoint, navpoint").forEach((np) => {
        const label = np.querySelector("navLabel text, navlabel text, text")?.textContent;
        add(dirOf(ncxPath), np.querySelector("content")?.getAttribute("src"), label);
      });
    }
  } catch {
    /* contents list is optional */
  }
  void manifest;
  return map;
}

function resolveEntry(names: string[], base: string, href: string): string | null {
  const clean = decodeURIComponent(href.split("#")[0]!);
  const direct = `${base}${clean}`;
  if (names.includes(direct)) return direct;
  const tail = clean.split("/").pop() ?? clean;
  return names.find((n) => n.endsWith(`/${tail}`) || n === tail) ?? null;
}

type PdfLine = { text: string; size: number; right: number; page: number };

const CHAPTERISH =
  /^(chapter|chap\.?|ch\.?|episode|ep\.?|part|book|volume|vol\.?|prologue|epilogue|interlude|side story|extra|afterword|act)\b|^\d+[.:)]?\s/i;
const CONTENTS = /^(table of )?contents:?$/i;

/** Read every page as lines, remembering each line's font size and right edge. */
async function readPdfLines(bytes: Uint8Array) {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(bytes);
  const lines: PdfLine[] = [];
  const pageRight = new Map<number, number>();
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    let cur: { parts: string[]; size: number; y: number; right: number } | null = null;
    const flush = () => {
      if (!cur) return;
      const text = cur.parts.join("").replace(/\s+/g, " ").trim();
      if (text) lines.push({ text, size: cur.size, right: cur.right, page: p });
      cur = null;
    };
    for (const raw of content.items as unknown[]) {
      const it = raw as { str?: string; transform?: number[]; width?: number; hasEOL?: boolean };
      if (typeof it.str !== "string" || !it.transform) continue;
      const size = Math.round(Math.abs(it.transform[3] ?? 0));
      const x = it.transform[4] ?? 0;
      const y = it.transform[5] ?? 0;
      const right = x + (it.width ?? 0);
      if (cur && Math.abs(cur.y - y) > 2) flush();
      if (it.str.trim()) {
        if (!cur) cur = { parts: [], size, y, right };
        cur.parts.push(it.str);
        cur.size = Math.max(cur.size, size);
        cur.right = Math.max(cur.right, right);
        pageRight.set(p, Math.max(pageRight.get(p) ?? 0, right));
      }
      if (it.hasEOL) flush();
    }
    flush();
  }
  const meta = await pdf.getMetadata().catch(() => null);
  const info = (meta?.info ?? {}) as { Title?: string; Author?: string };
  return { lines, pageRight, info };
}

/** Drop page numbers and lines repeated at the top/bottom of many pages. */
function dropPageFurniture(lines: PdfLine[]) {
  const pages = new Set(lines.map((l) => l.page)).size || 1;
  const edges = new Map<string, number>();
  const byPage = new Map<number, PdfLine[]>();
  for (const l of lines) byPage.set(l.page, [...(byPage.get(l.page) ?? []), l]);
  for (const pl of byPage.values()) {
    for (const l of [pl[0], pl[pl.length - 1]]) {
      if (!l) continue;
      const key = l.text.replace(/\d+/g, "#");
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return lines.filter((l) => {
    if (/^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d+)?$/i.test(l.text)) return false;
    const key = l.text.replace(/\d+/g, "#");
    return !(pages > 6 && (edges.get(key) ?? 0) > pages * 0.4);
  });
}

/** Join lines that were wrapped by the page width back into real paragraphs. */
function reflow(lines: PdfLine[], pageRight: Map<number, number>) {
  const paragraphs: string[] = [];
  let buf = "";
  let prev: PdfLine | null = null;
  for (const l of lines) {
    const full = prev ? prev.right >= (pageRight.get(prev.page) ?? 0) - 18 : false;
    const ended = prev ? /[.!?…"”’)\]*:]$/.test(prev.text) && !full : true;
    if (prev && full && !ended) {
      buf = buf.endsWith("-") && /^[a-z]/.test(l.text) ? buf.slice(0, -1) + l.text : `${buf} ${l.text}`;
    } else {
      if (buf) paragraphs.push(buf);
      buf = l.text;
    }
    prev = l;
  }
  if (buf) paragraphs.push(buf);
  return paragraphs;
}

function chapterFrom(title: string, paragraphs: string[]): UploadedChapter {
  return {
    title: title.trim() || "Chapter",
    paragraphs,
    html: paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n"),
    words: countWords(paragraphs),
  };
}

/** Read a PDF: chapters start at lines printed larger than the body text. */
export async function parsePdfBook(
  bytes: Uint8Array,
  fallbackTitle: string,
): Promise<UploadedBook> {
  const { lines: rawLines, pageRight, info } = await readPdfLines(bytes);
  const lines = dropPageFurniture(rawLines);
  if (!lines.length) throw new Error("That PDF has no selectable text (it may be scanned images).");

  const sizeChars = new Map<number, number>();
  for (const l of lines) sizeChars.set(l.size, (sizeChars.get(l.size) ?? 0) + l.text.length);
  const body = [...sizeChars].sort((a, b) => b[1] - a[1])[0]![0];
  const isHeading = (l: PdfLine) => l.size >= body * 1.15 && l.text.length <= 120;

  const headings = lines.filter(isHeading);
  const chapterHeadings = headings.filter((l) => CHAPTERISH.test(l.text));
  const useSizes = chapterHeadings.length >= 2 || headings.length >= 3;
  const title = info.Title?.split(" / ")[0]?.trim() || fallbackTitle;
  const author = info.Author?.trim() || "Unknown";

  if (!useSizes) {
    // No visible heading styling: fall back to text headings, but rejoin wrapped lines first.
    const text = reflow(lines, pageRight).join("\n");
    const parsed = parseTextBook(text, title);
    return { ...parsed, author };
  }

  const splitAt = chapterHeadings.length >= 2 ? (l: PdfLine) => isHeading(l) && CHAPTERISH.test(l.text) : isHeading;
  const chapters: UploadedChapter[] = [];
  let curTitle: string | null = null;
  let curLines: PdfLine[] = [];
  const push = () => {
    if (curTitle === null || CONTENTS.test(curTitle)) return;
    const ch = chapterFrom(curTitle, reflow(curLines, pageRight));
    if (ch.words > 0) chapters.push(ch);
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (CONTENTS.test(l.text) && isHeading(l)) {
      push();
      curTitle = l.text;
      curLines = [];
      continue;
    }
    if (splitAt(l)) {
      // Merge a heading that wrapped onto two lines.
      let t = l.text;
      while (lines[i + 1] && isHeading(lines[i + 1]!) && !splitAt(lines[i + 1]!) && lines[i + 1]!.page === l.page) {
        t += ` ${lines[++i]!.text}`;
      }
      push();
      curTitle = t;
      curLines = [];
      continue;
    }
    if (curTitle !== null) curLines.push(l);
  }
  push();

  if (chapters.length === 0) {
    const parsed = parseTextBook(reflow(lines, pageRight).join("\n"), title);
    return { ...parsed, author };
  }
  return { title, author, chapters };
}
