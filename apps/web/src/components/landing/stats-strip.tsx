import { Glyph } from "@/components/ui/glyph";
import type { StatCell } from "@/lib/landing";

const icons = ["flame", "users", "market", "credits"] as const;
const colors = ["text-ember", "text-cyber", "text-won", "text-primary"] as const;

export function StatsStrip({ cells }: { cells: readonly StatCell[] }) {
  return (
    <dl className="grid grid-cols-2 gap-y-5 border-y border-border py-5 sm:grid-cols-4 sm:py-7">
      {cells.map((cell, index) => (
        <div key={cell.label}
          className="relative flex min-w-0 flex-col-reverse justify-center gap-0.5 border-border even:border-l even:pl-3 sm:not-first:border-l sm:not-first:pl-[clamp(1.25rem,3vw,3rem)]">
          <dt className="flex items-center gap-2 text-[0.8rem] max-[370px]:text-[.72rem] max-[370px]:gap-1.5 text-muted first-letter:uppercase sm:text-sm">
            <Glyph name={icons[index]} size={16} className={`shrink-0 ${colors[index]}`} />
            <span className="first-letter:uppercase">{cell.label}</span>
          </dt>
          <dd className="text-[clamp(1.45rem,2.4vw,2rem)] leading-tight font-semibold tracking-[-.045em] tabular-nums">{cell.value}</dd>
        </div>
      ))}
    </dl>
  );
}
