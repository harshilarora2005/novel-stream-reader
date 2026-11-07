import { fonts, setSettings, themes, useSettings } from "@/lib/settings";
import { X, Palette, Type, AlignJustify, MoveHorizontal, Pencil, Wand2, Music } from "lucide-react";

export function ReaderSettings({ open, onClose, onEditChapter, onFixSpacing, fixing }: { open: boolean; onClose: () => void; onEditChapter?: (() => void) | undefined; onFixSpacing?: (() => void) | undefined; fixing?: boolean }) {
  const s = useSettings();

  return (
    <>
      <div
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-ink/40 transition-opacity ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[380px] flex-col border-l border-line bg-paper transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line px-5 py-4">
          <h2 className="truncate font-display text-xl">Reader settings</h2>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="shrink-0 text-ink-soft hover:text-ink"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="flex-1 space-y-8 overflow-y-auto px-5 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          {onEditChapter && (
            <button
              onClick={onEditChapter}
              className="flex w-full items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left hover:border-inkline"
            >
              <Pencil className="size-4 text-ink-soft" />
              <span>
                <span className="block font-sans text-sm text-ink">Edit this chapter</span>
                <span className="block font-sans text-xs text-ink-soft">Remove lines or words, then save</span>
              </span>
            </button>
          )}
          {onFixSpacing && (
            <button
              onClick={onFixSpacing}
              disabled={fixing}
              className="mt-2 flex w-full items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left hover:border-inkline disabled:opacity-50"
            >
              <Wand2 className="size-4 text-ink-soft" />
              <span>
                <span className="block font-sans text-sm text-ink">{fixing ? "Fixing…" : "Fix broken spacing"}</span>
                <span className="block font-sans text-xs text-ink-soft">Rejoin sentences split across lines</span>
              </span>
            </button>
          )}
          <section>
            <p className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <Palette className="size-4" /> Theme
            </p>
            <div className="grid grid-cols-3 gap-2">
              {themes.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSettings({ theme: t.id, autoNight: false })}
                  className={`flex flex-col items-center gap-2 rounded-xl border p-2.5 transition-colors ${
                    s.theme === t.id
                      ? "border-pencil bg-pencil-soft/50"
                      : "border-line hover:border-inkline"
                  }`}
                >
                  <span
                    className="size-8 rounded-full border border-inkline"
                    style={{ backgroundColor: t.swatch }}
                  />
                  <span className="font-mono text-[10px] text-ink-soft">{t.label}</span>
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">
              <span>Auto night after dark</span>
              <input
                type="checkbox"
                checked={s.autoNight}
                onChange={(e) => setSettings({ autoNight: e.target.checked })}
                className="size-4 accent-pencil"
              />
            </label>
          </section>

          <section>
            <p className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <Type className="size-4" /> Font
            </p>
            <div className="space-y-2">
              {fonts.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setSettings({ font: f.id })}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3 transition-colors ${
                    s.font === f.id
                      ? "border-pencil bg-pencil-soft/40"
                      : "border-line hover:border-inkline"
                  }`}
                  style={{ fontFamily: f.stack }}
                >
                  <span className="text-base">{f.label}</span>
                  <span className="text-sm text-ink-soft">Aa</span>
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <span className="flex items-center gap-2">
                <Type className="size-4" /> Font size
              </span>
              <span className="text-ink">{s.size}px</span>
            </div>
            <input
              type="range"
              min={14}
              max={28}
              value={s.size}
              onChange={(e) => setSettings({ size: Number(e.target.value) })}
              className="w-full accent-pencil"
            />
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <span className="flex items-center gap-2">
                <AlignJustify className="size-4" /> Line spacing
              </span>
              <span className="text-ink">{s.leading.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={1.3}
              max={2.4}
              step={0.1}
              value={s.leading}
              onChange={(e) => setSettings({ leading: Number(e.target.value) })}
              className="w-full accent-pencil"
            />
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <span className="flex items-center gap-2">
                <MoveHorizontal className="size-4" /> Width
              </span>
              <span className="text-ink">{s.width}ch</span>
            </div>
            <input
              type="range"
              min={40}
              max={90}
              value={s.width}
              onChange={(e) => setSettings({ width: Number(e.target.value) })}
              className="w-full accent-pencil"
            />
          </section>
          <section className="space-y-3">
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <AlignJustify className="size-4" /> Page
            </p>
            <Seg value={s.align} onChange={(v) => setSettings({ align: v })} options={[["left", "Ragged"], ["justify", "Justified"]]} />
            <Seg value={s.flow} onChange={(v) => setSettings({ flow: v })} options={[["single", "One chapter"], ["continuous", "Continuous"]]} />
            <Toggle label="Indent paragraphs" checked={s.indent} onChange={(v) => setSettings({ indent: v })} />
            <Toggle label="Progress & time left" checked={s.hud} onChange={(v) => setSettings({ hud: v })} />
            <div>
              <div className="mb-2 flex justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">
                <span>Paragraph spacing</span><span className="text-ink">{s.paraGap.toFixed(1)}</span>
              </div>
              <input type="range" min={0.4} max={2.5} step={0.1} value={s.paraGap} onChange={(e) => setSettings({ paraGap: Number(e.target.value) })} className="w-full accent-pencil" />
            </div>
          </section>

          <section className="space-y-3">
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-soft">
              <Music className="size-4" /> Ambient sound
            </p>
            <div className="grid grid-cols-5 gap-1.5">
              {([["off", "Off"], ["rain", "Rain"], ["hearth", "Hearth"], ["cafe", "Café"], ["brown", "Hush"]] as const).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setSettings({ ambient: id })}
                  className={`rounded-xl border py-2 font-mono text-[10px] ${s.ambient === id ? "border-pencil bg-pencil-soft/50 text-ink" : "border-line text-ink-soft hover:border-inkline"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            {s.ambient !== "off" && (
              <input type="range" min={0.05} max={1} step={0.05} value={s.ambientVol} onChange={(e) => setSettings({ ambientVol: Number(e.target.value) })} aria-label="Ambient volume" className="w-full accent-pencil" />
            )}
          </section>
        </div>
      </aside>
    </>
  );
}

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: ReadonlyArray<readonly [T, string]> }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1">
      {options.map(([id, label]) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={`rounded-lg py-2 font-sans text-xs ${value === id ? "bg-pencil-soft text-ink" : "text-ink-soft hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-pencil" />
    </label>
  );
}
