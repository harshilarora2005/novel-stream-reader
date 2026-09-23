import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CloudDownload, Loader2, CheckCircle2 } from "lucide-react";
import { getChapter } from "@/lib/books.functions";
import { Button } from "@/components/ui/button";

/** Downloads every chapter into the on-device cache so the book reads with no network. */
export function SaveOffline({ bookId, numbers }: { bookId: string; numbers: number[] }) {
  const qc = useQueryClient();
  const fetchChapter = useServerFn(getChapter);
  const [done, setDone] = useState(0);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  async function run() {
    setState("busy");
    setDone(0);
    try {
      let i = 0;
      const queue = [...numbers];
      const worker = async () => {
        while (queue.length) {
          const n = queue.shift()!;
          await qc.prefetchQuery({
            queryKey: ["chapter", bookId, n],
            queryFn: () => fetchChapter({ data: { bookId, n } }),
            staleTime: 24 * 60 * 60 * 1000,
          });
          setDone(++i);
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      setState("done");
    } catch {
      setState("error");
    }
  }

  return (
    <Button variant="outline" className="mt-2 h-10 w-full border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white" disabled={state === "busy" || numbers.length === 0} onClick={() => void run()}>
      {state === "busy" ? <Loader2 className="animate-spin" /> : state === "done" ? <CheckCircle2 /> : <CloudDownload />}
      {state === "busy"
        ? `Saving ${done}/${numbers.length}…`
        : state === "done"
          ? "Saved for offline reading"
          : state === "error"
            ? "Couldn't save all — try again"
            : "Save for offline"}
    </Button>
  );
}
