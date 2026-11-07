import { useEffect, useRef, useState } from "react";

const WPM_KEY = "marginal.wpm.v1";

/** Personal pace: averages observed words/minute, falling back to 230. */
function readWpm() {
  try {
    const v = Number(localStorage.getItem(WPM_KEY));
    return v > 60 && v < 1500 ? v : 230;
  } catch {
    return 230;
  }
}

export function ReadingHud({
  words,
  chapterKey,
  visible,
  continuous,
  hasNext,
  nextTitle,
  onAdvance,
}: {
  words: number;
  chapterKey: string;
  visible: boolean;
  continuous: boolean;
  hasNext: boolean;
  nextTitle?: string | undefined;
  onAdvance: () => void;
}) {
  const [frac, setFrac] = useState(0);
  const [wpm, setWpm] = useState(230);
  const start = useRef({ t: Date.now(), f: 0 });
  const advanced = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => setWpm(readWpm()), []);

  useEffect(() => {
    advanced.current = false;
    start.current = { t: Date.now(), f: 0 };
    setFrac(0);
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const body = document.querySelector<HTMLElement>("[data-reading-body]");
        if (!body) return;
        const r = body.getBoundingClientRect();
        const total = r.height - window.innerHeight * 0.6;
        const f = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1;
        setFrac(f);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      // learn pace from this chapter visit
      const mins = (Date.now() - start.current.t) / 60000;
      const read = words * Math.max(0, fracRef.current - start.current.f);
      if (mins > 1 && read > 150) {
        const observed = read / mins;
        if (observed > 60 && observed < 1500) {
          const blended = Math.round(readWpm() * 0.7 + observed * 0.3);
          try {
            localStorage.setItem(WPM_KEY, String(blended));
          } catch {
            /* ignore */
          }
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterKey]);

  const fracRef = useRef(0);
  fracRef.current = frac;

  // Continuous flow: reaching the divider below the chapter turns the page.
  useEffect(() => {
    if (!continuous || !hasNext) return;
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        if (es[0]?.isIntersecting && !advanced.current && fracRef.current > 0.9) {
          advanced.current = true;
          onAdvance();
        }
      },
      { rootMargin: "0px 0px -20% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [continuous, hasNext, chapterKey, onAdvance]);

  const left = Math.max(0, Math.ceil((words * (1 - frac)) / wpm));

  return (
    <>
      {continuous && hasNext && (
        <div ref={sentinel} className="mx-auto mt-16 max-w-[520px] px-5 pb-[40vh] text-center">
          <div className="flex items-center justify-center gap-3 text-pencil" aria-hidden>
            <span className="h-px w-16 bg-inkline" />
            <span>❦</span>
            <span className="h-px w-16 bg-inkline" />
          </div>
          <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.25em] text-ink-soft">Keep scrolling for</p>
          <p className="mt-2 font-display text-xl italic text-ink">{nextTitle}</p>
        </div>
      )}
      {visible && words > 0 && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-20"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto flex max-w-[720px] items-center justify-between px-5 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
            <span className="rounded-full bg-paper/85 px-2 py-0.5 backdrop-blur">{Math.round(frac * 100)}%</span>
            <span className="rounded-full bg-paper/85 px-2 py-0.5 backdrop-blur">
              {left === 0 ? "Chapter end" : `${left} min left`}
            </span>
          </div>
          <div className="h-[2px] w-full bg-ink/10">
            <div className="h-full bg-pencil/80 transition-[width] duration-200" style={{ width: `${frac * 100}%` }} />
          </div>
        </div>
      )}
    </>
  );
}
