import { cycleTheme, useSettings, themes } from "@/lib/settings";
import { CircleHalf } from "lucide-react";

export function ThemeToggle() {
  const { theme } = useSettings();
  const label = themes.find((t) => t.id === theme)?.label ?? "Light";

  return (
    <button
      onClick={cycleTheme}
      aria-label={`Theme: ${label}. Change theme`}
      className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border border-line px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors hover:border-inkline hover:text-ink"
    >
      <CircleHalf aria-hidden="true" className="size-3.5" />
      {label}
    </button>
  );
}
