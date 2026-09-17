import { extractFromHtml, fetchPage } from "./src/lib/extract.server";
for (const url of [
  "https://dobynovels.com/the-villainous-minister-refuses-to-repent-1/",
  "https://en.wikisource.org/wiki/Alice%27s_Adventures_in_Wonderland_(1866)/Chapter_1",
]) {
  const { html, finalUrl } = await fetchPage(url);
  const ex = extractFromHtml(html, finalUrl);
  console.log(new URL(url).hostname, "|", ex.title, "| words", ex.words, "| html", ex.html.length, "| flagged", ex.flagged);
  console.log("  hasComments:", /wpd|comment|Leave a Reply/i.test(ex.html));
}
