import { useEffect, useState } from "react";
import { X, Trash2, Undo2, Save } from "lucide-react";

/** Full-screen editor: tweak, trim or delete paragraphs, then save. */
export function ChapterEditor({
  open,
  title,
  paragraphs,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  paragraphs: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (paras: string[]) => void;
}) {
  const [items, setItems] = useState<{ text: string; gone: boolean }[]>([]);
  const [find, setFind] = useState("");

  useEffect(() => {
    if (open) {
      setItems(paragraphs.map((text) => ({ text, gone: false })));
      setFind("");
    }
  }, [open, paragraphs]);

  if (!open) return null;
  const removed = items.filter((i) => i.gone).length;
  const dirty = removed > 0 || items.some((it, i) => it.text !== paragraphs[i]);

  const removeWord = () => {
    const w = find.trim();
    if (!w) return;
    const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    setItems((xs) => xs.map((x) => ({ ...x, text: x.text.replace(re, "").replace(/ {2,}/g, " ").trim() })));
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-paper">
      <header className="flex items-center gap-2 border-b border-line px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button onClick={onClose} aria-label="Close editor" className="rounded-full p-2 text-ink-soft hover:bg-paper-deep">
          <X className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-sans text-[11px] uppercase tracking-widest text-ink-soft">Editing</p>
          <p className="truncate font-display text-base text-ink">{title}</p>
        </div>
        <button
          disabled={!dirty || saving}
          onClick={() => onSave(items.filter((i) => !i.gone && i.text.trim()).map((i) => i.text.trim()))}
          className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 font-sans text-sm text-paper disabled:opacity-40"
        >
          <Save className="size-4" /> {saving ? "Saving…" : "Save"}
        </button>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 font-sans text-xs text-ink-soft">
        <input
          value={find}
          onChange={(e) => setFind(e.target.value)}
          placeholder="Word or phrase to remove everywhere…"
          className="min-h-9 flex-1 rounded-full border border-line bg-transparent px-3 text-sm text-ink outline-none focus:border-inkline"
        />
        <button onClick={removeWord} disabled={!find.trim()} className="min-h-9 rounded-full border border-line px-3 hover:text-ink disabled:opacity-40">
          Remove all
        </button>
        {removed > 0 && <span>{removed} line{removed > 1 ? "s" : ""} removed</span>}
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4">
        <div className="mx-auto max-w-2xl space-y-2">
          {items.map((it, i) => (
            <div key={i} className={`group flex gap-2 rounded-xl border p-2 ${it.gone ? "border-dashed border-line opacity-40" : "border-line/60"}`}>
              <textarea
                value={it.text}
                disabled={it.gone}
                onChange={(e) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                rows={Math.max(1, Math.ceil(it.text.length / 70))}
                className={`flex-1 resize-none bg-transparent font-serif text-[15px] leading-relaxed text-ink outline-none ${it.gone ? "line-through" : ""}`}
              />
              <button
                onClick={() => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, gone: !x.gone } : x)))}
                aria-label={it.gone ? "Restore line" : "Delete line"}
                className="self-start rounded-full p-2 text-ink-soft hover:bg-paper-deep hover:text-ink"
              >
                {it.gone ? <Undo2 className="size-4" /> : <Trash2 className="size-4" />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
