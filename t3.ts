import { parseHTML } from "linkedom";
const url = "https://dobynovels.com/the-villainous-minister-refuses-to-repent-1/";
const html = await (await fetch(url, { headers: { "user-agent": "Mozilla/5.0 Chrome/124.0" } })).text();
const SEL = ["script","style","nav","header","footer","aside","form","iframe","noscript","svg","button","input","select","textarea","video","audio","figure figcaption","#comments","#comment","#respond","#disqus_thread","#comment-list","#reply-title",'[id*="comment"]','[class*="comment"]','[id*="disqus"]','[class*="disqus"]','[class*="livere"]','[class*="fb-comments"]','[class*="wpd-"]','[id*="wpdiscuz"]','[class*="advert"]','[class*="adsbygoogle"]','[class*="ad-slot"]','[class*="ad-wrap"]','[class*="ads-"]','[id*="google_ads"]','ins.adsbygoogle','[class*="share"]','[class*="social"]','[class*="sponsor"]','[class*="newsletter"]','[class*="subscribe"]','[class*="donate"]','[class*="patreon"]','[class*="related"]','[class*="recommend"]','[class*="popular"]','[class*="sidebar"]','[id*="sidebar"]','[class*="widget"]','[class*="breadcrumb"]','[class*="pagination"]','[class*="chapter-nav"]','[class*="nav-links"]','[class*="post-meta"]','[class*="entry-meta"]','[class*="author-box"]','[class*="cookie"]','[class*="banner"]','[class*="popup"]','[class*="modal"]','[class*="toolbar"]','[class*="rating"]','[class*="vote"]','[aria-hidden="true"]','[hidden]'];
for (const sel of SEL) {
  const { document } = parseHTML(html);
  const target = document.querySelector(".epcontent");
  document.querySelectorAll(sel).forEach((el) => el.remove());
  const still = document.querySelector(".epcontent");
  if (!still) console.log("KILLED BY", sel, "matched", target ? "yes" : "n/a");
}
