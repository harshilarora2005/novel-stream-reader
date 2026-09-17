import { fetchPage, extractFromHtml, findChapterLinks, findNextLink, pageMeta } from "./src/lib/extract.server";
const url = "https://dobynovels.com/the-villainous-minister-refuses-to-repent-1/";
const { html, finalUrl } = await fetchPage(url);
console.log("len", html.length, finalUrl);
const ex = extractFromHtml(html, finalUrl);
console.log("title", ex.title, "words", ex.words, "paras", ex.paragraphs.length, "flagged", ex.flagged);
console.log("first", ex.paragraphs.slice(0,3));
console.log("links", findChapterLinks(html, finalUrl).length, "next", findNextLink(html, finalUrl));
console.log("meta", pageMeta(html, finalUrl));
