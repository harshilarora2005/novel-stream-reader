import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

export type ExtractedChapter = {
  title: string;
  paragraphs: string[];
  html: string;
  words: number;
  url: string;
  flagged: boolean;
};


const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export type Engine = "direct" | "dynamic";

/**
 * Fetch a page with the engine the reader chose. "direct" is fast and free;
 * "dynamic" renders the page through Firecrawl for hosts that block us.
 * No silent switching between the two — the choice is the reader's.
 */
export async function fetchPage(
  url: string,
  engine: Engine = "direct",
  attempts = 2,
): Promise<{ html: string; finalUrl: string; source: "direct" | "dynamic" }> {
  if (engine === "dynamic") return fetchDynamicPage(url);

  let lastError = "";
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(Math.min(15000, 1500 * 2 ** (i - 1)) + Math.random() * 400);
    try {
      const res = await fetch(url, {
        headers: {
          "user-agent": UA,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en-US,en;q=0.9",
        },
        redirect: "follow",
      });
      if (res.ok) {
        const html = await res.text();
        return { html, finalUrl: res.url || url, source: "direct" };
      }
      lastError = `${res.status}`;
      // Throttled or a server hiccup: worth another try. Anything else is final.
      if (res.status !== 429 && res.status !== 408 && res.status < 500) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) await sleep(Math.min(20000, retryAfter * 1000));
    } catch (err) {
      lastError = err instanceof Error ? err.message : "network error";
    }
  }

  throw new Error(`Could not load that page (${lastError || "no response"}).`);
}


type FirecrawlDocument = {
  html?: string;
  rawHtml?: string;
  metadata?: { sourceURL?: string; url?: string };
};

async function fetchDynamicPage(
  url: string,
): Promise<{ html: string; finalUrl: string; source: "dynamic" }> {
  const lovableKey = process.env['LOVABLE_API_KEY'];
  const firecrawlKey = process.env['FIRECRAWL_API_KEY'];
  if (!lovableKey || !firecrawlKey) throw new Error("dynamic fallback is unavailable");

  const response = await fetch("https://connector-gateway.lovable.dev/firecrawl/v2/scrape", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": firecrawlKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      url,
      formats: ["html", "rawHtml"],
      onlyMainContent: false,
      waitFor: 500,
    }),
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240);
    console.error(`Dynamic chapter fetch failed [${response.status}]: ${detail}`);
    throw new Error(`dynamic fallback returned ${response.status}`);
  }

  const payload = (await response.json()) as FirecrawlDocument & { data?: FirecrawlDocument };
  const document = payload.data ?? payload;
  const html = document.rawHtml || document.html || "";
  if (!html) throw new Error("dynamic fallback returned no page content");
  return {
    html,
    finalUrl: document.metadata?.sourceURL || document.metadata?.url || url,
    source: "dynamic",
  };
}


export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function absolute(href: string, base: string) {
  try {
    return new URL(href, base).toString();
  } catch {
    return null;
  }
}

const JUNK = [
  /^(share|tweet|facebook|comments?|advertisement|report chapter|bookmark)/i,
  /(read|support) (this )?(novel|chapter) (on|at)/i,
  /^(previous|next) chapter/i,
  /^translator('s)? note/i,
  /^author('s)? note/i,
  /^\d+\s*(comments?|replies)/i,
  /^(leave a (reply|comment)|post a comment|log in to (reply|comment))/i,
  /^(related|you may also like|recommended|more chapters|latest chapters)/i,
  /^(subscribe|join our discord|follow us|donate|buy me a coffee|patreon)/i,
  /^(tags?|categories|posted (on|by)|published|updated on)\s*:/i,
  /^(copyright|all rights reserved|©)/i,
  /^(sponsored|ads? by)/i,
];

/** Site furniture that never belongs in a chapter: comments, ads, sharing, related posts. */
const JUNK_SELECTORS = [
  "script","style","nav","header","footer","aside","form","iframe","noscript","svg","button","input","select","textarea","video","audio","figure figcaption",
  "#comments","#comment","#respond","#disqus_thread","#comment-list","#reply-title",
  '[id*="comment"]','[class*="comment"]','[id*="disqus"]','[class*="disqus"]','[class*="livere"]','[class*="fb-comments"]','[class*="wpd-"]','[id*="wpdiscuz"]',
  '[class*="advert"]','[class*="adsbygoogle"]','[class*="ad-slot"]','[class*="ad-wrap"]','[class*="ads-"]','[id*="google_ads"]','ins.adsbygoogle',
  '[class*="share"]','[class*="social"]','[class*="sponsor"]','[class*="newsletter"]','[class*="subscribe"]','[class*="donate"]','[class*="patreon"]',
  '[class*="related"]','[class*="recommend"]','[class*="popular"]','[class*="sidebar"]','[id*="sidebar"]','[class*="widget"]','[class*="breadcrumb"]',
  '[class*="pagination"]','[class*="chapter-nav"]','[class*="nav-links"]','[class*="post-meta"]','[class*="entry-meta"]','[class*="author-box"]',
  '[class*="cookie"]','[class*="banner"]','[class*="popup"]','[class*="modal"]','[class*="toolbar"]','[class*="rating"]','[class*="vote"]',
  '[aria-hidden="true"]','[hidden]',
];

/** Wrappers whose name says "not the story": comments, sidebars, ads, navigation. */
const JUNKY_NAME =
  /comment|disqus|wpd|livere|sidebar|widget|related|recommend|popular|footer|header|navbar|menu|share|social|advert|sponsor|popup|modal|breadcrumb|pagination|newsletter|subscribe/i;

/**
 * Find the element that actually holds the chapter, so clutter removal can
 * never delete it. Sites often nest the story inside a wrapper named
 * "sidebar", "widget" and the like.
 */
function findContentRoot(document: Document): Element | null {
  let best: { el: Element; score: number } | null = null;
  for (const el of [...document.querySelectorAll("main,article,section,div")]) {
    const name = `${el.getAttribute("id") ?? ""} ${el.getAttribute("class") ?? ""}`;
    if (JUNKY_NAME.test(name)) continue;
    const paras = [...el.querySelectorAll("p")];
    if (paras.length < 3) continue;
    let score = 0;
    for (const p of paras) {
      const text = (p.textContent ?? "").trim();
      if (text.length > 40) score += text.length;
    }
    if (score < 400) continue;
    // Document order puts wrappers first, so a tight descendant wins near-ties.
    if (!best || score > best.score || (score >= best.score * 0.9 && best.el.contains(el))) {
      best = { el, score };
    }
  }
  return best?.el ?? null;
}

function stripJunk(document: Document, keep?: Element | null) {
  for (const sel of JUNK_SELECTORS) {
    try {
      document.querySelectorAll(sel).forEach((el) => {
        if (keep && (el === keep || el.contains(keep))) return;
        el.remove();
      });
    } catch {
      /* ignore unsupported selector */
    }
  }
}


function cleanParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 1)
    .filter((l) => !JUNK.some((re) => re.test(l)));
}

const KEEP_TAGS = new Set([
  "P","BR","EM","I","STRONG","B","U","S","SPAN","BLOCKQUOTE","HR","IMG",
  "H2","H3","H4","UL","OL","LI","SUP","SUB","SMALL","FIGURE","FIGCAPTION","CENTER","DIV",
]);

/** Keep italics, bold, images and paragraph structure; drop everything else. */
function sanitizeHtml(fragmentHtml: string, base: string): string {
  const { document } = parseHTML(`<div id="root">${fragmentHtml}</div>`);
  const root = document.getElementById("root");
  if (!root) return "";
  stripJunk(document as unknown as Document);

  const walk = (el: Element) => {
    for (const child of [...el.children]) walk(child as Element);
    const tag = el.tagName.toUpperCase();
    if (!KEEP_TAGS.has(tag)) {
      el.replaceWith(...[...el.childNodes]);
      return;
    }
    for (const attr of [...el.attributes]) el.removeAttribute(attr.name);
    if (tag === "IMG") {
      const src = absolute(el.getAttribute("data-src") || el.getAttribute("src") || "", base);
      if (!src) {
        el.remove();
        return;
      }
      el.setAttribute("src", src);
      el.setAttribute("loading", "lazy");
      el.setAttribute("alt", "");
    }
  };
  for (const child of [...root.children]) walk(child as Element);

  return (root.innerHTML || "")
    .replace(/<div>\s*<\/div>/g, "")
    .replace(/<p>\s*(&nbsp;)?\s*<\/p>/g, "")
    .trim();
}

/**
 * Some hosts write a whole chapter as one block with <br> line breaks instead of
 * paragraphs. Turn those line breaks into real paragraphs so the rest of the
 * extractor (which counts <p> elements) can see the story.
 */
function normalizeBrParagraphs(document: Document) {
  const containers = [...document.querySelectorAll("p,div,article,section,main,span")].filter(
    (el) => {
      const brs = [...el.children].filter((c) => c.tagName.toUpperCase() === "BR").length;
      if (brs < 4) return false;
      // Only rewrite the innermost block that owns the line breaks.
      return el.querySelectorAll("p").length === 0;
    },
  );

  for (const el of containers) {
    const groups: Node[][] = [[]];
    for (const node of [...el.childNodes]) {
      if ((node as Element).tagName?.toUpperCase() === "BR") {
        if (groups[groups.length - 1]!.length) groups.push([]);
        continue;
      }
      groups[groups.length - 1]!.push(node);
    }

    const paragraphs = groups
      .filter((g) => g.some((n) => (n.textContent ?? "").trim().length > 0))
      .map((g) => {
        const p = document.createElement("p");
        for (const node of g) p.appendChild(node);
        return p;
      });
    if (paragraphs.length < 3) continue;

    if (el.tagName.toUpperCase() === "P" || el.tagName.toUpperCase() === "SPAN") {
      el.replaceWith(...paragraphs);
    } else {
      el.replaceChildren(...paragraphs);
    }
  }
}

export function extractFromHtml(html: string, url: string): ExtractedChapter {
  const { document } = parseHTML(html);
  normalizeBrParagraphs(document as unknown as Document);
  const contentRoot = findContentRoot(document as unknown as Document);
  stripJunk(document as unknown as Document, contentRoot);

  let title = "";
  let paragraphs: string[] = [];
  let richHtml = "";

  try {
    const article = new Readability(document as unknown as Document, {
      charThreshold: 200,
    }).parse();
    if (article) {
      title = (article.title ?? "").trim();
      paragraphs = cleanParagraphs(article.textContent ?? "");
      richHtml = sanitizeHtml(article.content ?? "", url);
    }
  } catch {
    /* fall through to heuristic */
  }

  // The detected chapter container is usually more reliable than Readability
  // on novel hosts, so use it whenever it yields more text.
  const scopes: (Element | Document)[] = contentRoot
    ? [contentRoot, document as unknown as Document]
    : [document as unknown as Document];

  for (const scope of scopes) {
    if (paragraphs.join(" ").length >= 1200) break;
    const nodes = [...scope.querySelectorAll("p")];
    const candidate = cleanParagraphs(
      nodes
        .map((p) => (p.textContent ?? "").replace(/\s+/g, " ").trim())
        .filter((t) => t.length > 1)
        .join("\n"),
    );
    if (candidate.join(" ").length > paragraphs.join(" ").length) {
      paragraphs = candidate;
      richHtml = sanitizeHtml(
        scope === contentRoot && contentRoot
          ? contentRoot.innerHTML
          : nodes.map((p) => p.outerHTML).join("\n"),
        url,
      );
    }
  }


  if (!title) {
    const h = document.querySelector("h1,h2");
    title = (h?.textContent ?? document.title ?? "Chapter").replace(/\s+/g, " ").trim();
  }

  // Chapter headings often carry the site name; drop it.
  const site =
    document.querySelector('meta[property="og:site_name"]')?.getAttribute("content")?.trim() ?? "";
  title = stripSite(title, site);

  const words = paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
  return {
    title: title.slice(0, 200) || "Chapter",
    paragraphs,
    html: richHtml,
    words,
    url,
    flagged: words < 250,
  };
}


/** Drop the trailing site name web novel hosts append to page titles. */
function stripSite(title: string, site: string) {
  let t = title;
  if (site) {
    const re = new RegExp(`\\s*[-–—|]\\s*${site.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i");
    t = t.replace(re, "");
  }
  const parts = t.split(/\s+[-–—|]\s+/);
  if (parts.length > 1) {
    const tail = parts[parts.length - 1]!;
    const head = parts.slice(0, -1).join(" - ");
    if (head.length >= 8 && (/wikisource|library|novel|read|com$|net$|org$/i.test(tail) || tail.split(" ").length > 3))
      t = head;
  }
  return t.trim();
}

export function pageMeta(html: string, url: string) {
  const { document } = parseHTML(html);
  const meta = (sel: string, attr = "content") =>
    document.querySelector(sel)?.getAttribute(attr)?.trim() || "";

  const site = meta('meta[property="og:site_name"]');
  const rawTitle =
    meta('meta[property="og:title"]') ||
    (document.querySelector("h1")?.textContent ?? "").replace(/\s+/g, " ").trim() ||
    (document.title ?? "").replace(/\s+/g, " ").trim() ||
    new URL(url).hostname;

  const title = stripSite(rawTitle, site);

  const author =
    meta('meta[name="author"]') ||
    meta('meta[property="book:author"]') ||
    (
      document.querySelector(
        '[itemprop="author"],.author,.author-name,.novel-author,a[href*="author"]',
      )?.textContent ?? ""
    )
      .replace(/\s+/g, " ")
      .trim() ||
    "Unknown";

  const cover =
    meta('meta[property="og:image"]') ||
    absolute(document.querySelector(".cover img,.novel-cover img,img")?.getAttribute("src") ?? "", url) ||
    "";

  return { title: title.slice(0, 200), author: author.slice(0, 120), cover };
}

const CHAPTERISH = /(chapter|chap[\s._-]?\d|\bch[\s._-]?\d|episode|part[\s._-]?\d|\/c\d+|\-\d+\/?$)/i;

export function findChapterLinks(html: string, base: string) {
  const { document } = parseHTML(html);
  const found: { url: string; title: string; host: string }[] = [];
  const seen = new Set<string>();

  for (const a of [...document.querySelectorAll("a[href]")]) {
    if (inComments(a)) continue;
    const href = a.getAttribute("href") ?? "";
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
    const abs = absolute(href, base);
    if (!abs) continue;
    let u: URL;
    try {
      u = new URL(abs);
    } catch {
      continue;
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") continue;
    const text = (a.textContent ?? "").replace(/\s+/g, " ").trim();
    const clean = abs.split("#")[0]!;
    if (seen.has(clean)) continue;
    if (!CHAPTERISH.test(text) && !CHAPTERISH.test(u.pathname)) continue;
    if (/next|previous|prev|latest|last chapter|first chapter/i.test(text) && text.length < 20)
      continue;
    seen.add(clean);
    found.push({ url: clean, title: text || "Chapter", host: u.hostname });
  }

  // Some contents pages link chapters on a sister domain (a mirror that
  // redirects back). Keep whichever host supplies most of the chapters
  // instead of assuming the list lives on the same site.
  const counts = new Map<string, number>();
  for (const link of found) counts.set(link.host, (counts.get(link.host) ?? 0) + 1);
  let main = new URL(base).hostname;
  let bestCount = 0;
  for (const [hostname, count] of counts) {
    if (count > bestCount) {
      main = hostname;
      bestCount = count;
    }
  }

  return found.filter((l) => l.host === main).map(({ url, title }) => ({ url, title }));
}

/** Links inside a comment thread are never the story or the next chapter. */
function inComments(el: Element): boolean {
  let node: Element | null = el;
  for (let depth = 0; node && depth < 12; depth++) {
    const name = `${node.getAttribute?.("id") ?? ""} ${node.getAttribute?.("class") ?? ""}`;
    if (/comment|disqus|respond|wpd|reply/i.test(name)) return true;
    node = node.parentElement;
  }
  return false;
}

/** The trailing number in a chapter URL or link label, if there is one. */
function tailNumber(value: string): number | null {
  const m = value.match(/(\d+)(?!.*\d)/);
  return m ? Number(m[1]) : null;
}

export function findNextLink(html: string, base: string): string | null {
  const { document } = parseHTML(html);
  const baseClean = base.split("#")[0]!;
  const rel = document.querySelector('a[rel="next"]');
  if (rel && !inComments(rel)) {
    const abs = absolute(rel.getAttribute("href") ?? "", base);
    if (abs && abs.split("#")[0] !== baseClean) return abs.split("#")[0]!;
  }

  // Prefer the episode/chapter number the page announces; URL tails often
  // carry a part number ("…-success-1") that is not the chapter number.
  const heading = `${document.querySelector("h1,h2")?.textContent ?? ""} ${document.title ?? ""}`;
  const labelled = heading.match(/\b(?:episode|chapter|ep|ch|part)\s*(\d+)/i);
  const current = labelled ? Number(labelled[1]) : tailNumber(new URL(baseClean).pathname);
  let numbered: string | null = null;

  for (const a of [...document.querySelectorAll("a[href]")]) {
    if (inComments(a)) continue;
    const href = a.getAttribute("href") ?? "";
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
    if (/replytocom|#comment/i.test(href)) continue;
    const abs = absolute(href, base);
    if (!abs || abs.split("#")[0] === baseClean) continue;
    const target = abs.split("#")[0]!;

    const text = (a.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const cls = `${a.getAttribute("class") ?? ""} ${a.getAttribute("id") ?? ""}`.toLowerCase();
    if (
      /^(next|next chapter|next ›|next »|»|›|continue)$/.test(text) ||
      /\bnext[\s-]?(chapter|chap|page|episode)\b/.test(text) ||
      /next[-_]?chap|nextchap|btn-next|next-page/.test(cls)
    ) {
      return target;
    }

    // Many hosts label the link with the following number instead
    // ("Episode 12", "Chapter 12") — accept that as the next chapter.
    if (!numbered && current !== null && /^(episode|chapter|ch|ep|part)\b/i.test(text)) {
      if (tailNumber(text) === current + 1) numbered = target;
    }
  }

  return numbered;
}


export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "book"
  );
}
