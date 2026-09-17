import { parseHTML } from "linkedom";
const url = "https://dobynovels.com/the-villainous-minister-refuses-to-repent-1/";
const html = await (await fetch(url, { headers: { "user-agent": "Mozilla/5.0 Chrome/124.0" } })).text();
const { document } = parseHTML(html);
const cands = [...document.querySelectorAll("div,article,section")]
  .map((el) => ({ tag: el.tagName, id: el.getAttribute("id")||"", cls: (el.getAttribute("class")||"").slice(0,80), len: (el.textContent||"").length, ps: el.querySelectorAll("p").length }))
  .filter((c) => c.len > 3000)
  .sort((a,b)=>a.len-b.len).slice(0,12);
console.log(cands);
